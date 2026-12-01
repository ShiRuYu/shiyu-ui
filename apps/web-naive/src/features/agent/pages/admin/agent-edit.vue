<script lang="ts" setup>
import type { AgentApi } from '#/features/agent/api';
import type { AgentGraphApi } from '#/features/agent/api';
import type { NodeTypeApi } from '#/features/agent/api';

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';

import { Page, useVbenModal } from '@vben/common-ui';
import { useTabs } from '@vben/hooks';

import {
  NButton,
  NCheckbox,
  NCollapse,
  NCollapseItem,
  NEmpty,
  NForm,
  NFormItem,
  NInput,
  NModal,
  NSelect,
  NSpace,
  NSpin,
  NTag,
} from 'naive-ui';

import { message } from '#/adapter/naive';
import {
  createAdminAgent,
  getAdminAgentById,
  getAdminAgentListAll,
  updateAdminAgent,
} from '#/features/agent/api';
import {
  getCanvasConfig,
  getGraphConfig,
  updateCanvasConfig,
  updateGraphConfig,
  validateGraphConfig,
} from '#/features/agent/api';
import { getNodeTypes } from '#/features/agent/api';
import {
  activateVersion,
  archiveVersion,
  copyVersion,
  createVersion,
  deleteVersion,
  getVersionList,
  publishVersion,
} from '#/features/agent/api';
import {
  parseGraphConfig,
  buildGraphConfig as serializeGraphConfig,
} from '#/features/agent/composables';
import { AgentChatModal as AgentChat } from '#/features/agent/ui';
import { getDictByType } from '#/features/iam';
import { $t } from '#/locales';

import AgentBasicInfo from './modules/agent-basic-info.vue';
import AgentFlowCanvas from './modules/agent-flow-canvas.vue';
import AgentVersionManager from './modules/agent-version-manager.vue';
import NodeForm from './modules/node-form.vue';
import ValidateResult from './modules/validate-result.vue';

const route = useRoute();
const router = useRouter();

// Mode: read-only vs edit
const readonly = ref(route.query.readonly === 'true');
const isNew = ref(route.query.new === 'true');

// Agent selector (for direct entry without id)
const agentOptions = ref<Array<{ label: string; value: number }>>([]);
const selectedAgentId = ref<null | number>(null);
const loadingOptions = ref(false);

// Agent info
const agentId = ref('');
const agentName = ref('');
const agentDescription = ref('');
const agentStatus = ref(1);
const agentDetailId = ref(0);
const loadingAgent = ref(false);

// Version management
const versions = ref<Array<{ label: string; value: number }>>([]);
const versionMap = ref<
  Record<number, { description: string; status: number; versionNumber: string }>
>({});
const selectedVersionId = ref<null | number>(null);
const loadingVersions = ref(false);
const showCreateVersion = ref(false);
const newVersionNumber = ref('');
const newVersionDesc = ref('');
// Version number (e.g. "v1.0.0") the backend reports as currently active
// for this Agent (`AgentVO.currentVersion`); shown as “当前生效版”.
const currentVersionNumber = ref('');
const copyingDraft = ref(false);

// Graph form
const loading = ref(false);
const saving = ref(false);
const nodeTypesMeta = ref<NodeTypeApi.NodeTypeMetaVO[]>([]);

// Tab title
const { setTabTitle } = useTabs();

const [DebugModal, debugModalApi] = useVbenModal({
  connectedComponent: AgentChat,
  destroyOnClose: true,
});

const formNodes = ref<AgentGraphApi.FormNode[]>([]);
const formEdges = ref<AgentGraphApi.FormEdge[]>([]);
const canvasPositions = ref<Record<string, { x: number; y: number }>>({});

const startNode = ref('');
const endNode = ref('');
const savedInfoFingerprint = ref('');
const savedGraphFingerprint = ref('');

const showValidateResult = ref(false);
const validationResult = ref<AgentGraphApi.GraphValidationVO>({
  errors: [],
  valid: false,
  warnings: [],
});

// Node modal state
const showNodeModal = ref(false);
const editingNode = ref<AgentGraphApi.FormNode>({
  id: '',
  nodeName: '',
  nodeType: '',
  enabled: true,
  description: '',
  config: {},
});
const isNewNode = ref(false);

// Normal edge modal state
const showEdgeModal = ref(false);
const edgeSource = ref('');
const edgeTarget = ref('');
const isNewEdge = ref(false);
const editingEdgeId = ref('');

// Conditional edge modal state
const showCondEdgeModal = ref(false);
const condEdgeSource = ref('');
const condEdgeTarget = ref('');
const condEdgeType = ref('');
const condEdgeMapping = ref('');
const condEdgeIsDefault = ref(false);
const isNewCondEdge = ref(false);
const condEdgeIntentOptions = ref<Array<{ label: string; value: string }>>([]);

async function loadCondEdgeIntentOptions() {
  try {
    const res: any = await getDictByType('INTENT_CODE');
    const data = Array.isArray(res) ? res : (res?.data ?? []);
    condEdgeIntentOptions.value = data.map((item: any) => ({
      label: item.dictLabel,
      value: item.dictValue,
    }));
  } catch {
    condEdgeIntentOptions.value = [];
    message.warning('意图编码字典加载失败，映射值需手动输入');
  }
}

const selectedVersionInfo = computed(() => {
  if (!selectedVersionId.value) return null;
  return versionMap.value[selectedVersionId.value] || null;
});

/** Only DRAFT (status 0) versions accept graph writes on the backend. */
const isDraftSelected = computed(
  () => selectedVersionInfo.value?.status === 0,
);

/** Request id guarding loadGraph against out-of-order responses. */
let loadGraphRequestId = 0;
/**
 * How many upcoming version selections are programmatic (loadVersions /
 * create / activate / revert) and must skip the dirty-confirm. Consumed by
 * the watcher itself: a plain boolean reset synchronously after assignment
 * would already be false when the async watcher runs.
 */
const suppressVersionSwitchConfirm = ref(0);
const graphLoadError = ref('');
const graphLoadFailed = ref(false);

/** Programmatic version selection that skips the dirty-confirm once. */
function selectVersionId(id: null | number) {
  if (selectedVersionId.value === id) return;
  suppressVersionSwitchConfirm.value += 1;
  selectedVersionId.value = id;
}

const statusOptions = [
  { label: $t('agent.adminEditEnabled'), value: 1 },
  { label: $t('agent.adminEditDisabled'), value: 0 },
];

const nodeOptions = computed(() =>
  formNodes.value.map((n) => ({
    label: `${n.nodeName} (${n.id})`,
    value: n.id,
  })),
);

const infoFingerprint = computed(() =>
  JSON.stringify({
    agentDescription: agentDescription.value,
    agentId: agentId.value,
    agentName: agentName.value,
    agentStatus: agentStatus.value,
  }),
);

const graphFingerprint = computed(() =>
  JSON.stringify({
    canvasPositions: canvasPositions.value,
    endNode: endNode.value,
    formEdges: formEdges.value,
    formNodes: formNodes.value,
    startNode: startNode.value,
  }),
);

const isDirty = computed(
  () =>
    (!readonly.value && infoFingerprint.value !== savedInfoFingerprint.value) ||
    (!readonly.value &&
      Boolean(selectedVersionId.value) &&
      graphFingerprint.value !== savedGraphFingerprint.value),
);

function confirmLeave(): boolean {
  // The router guard requires a synchronous browser decision.
  // oxlint-disable-next-line eslint/no-alert
  return !isDirty.value || window.confirm($t('agent.adminEditUnsavedConfirm'));
}

function handleBeforeUnload(event: BeforeUnloadEvent) {
  if (!isDirty.value) return;
  event.preventDefault();
  event.returnValue = '';
}

onBeforeRouteLeave(() => confirmLeave());

// --------------- Lifecycle ---------------

onMounted(async () => {
  window.addEventListener('beforeunload', handleBeforeUnload);
  savedInfoFingerprint.value = infoFingerprint.value;
  savedGraphFingerprint.value = graphFingerprint.value;
  const id = route.query.id as string;
  const isNewMode = route.query.new === 'true';
  if (id) {
    agentDetailId.value = Number(id);
    await loadAgentDetail(Number(id));
  } else if (!isNewMode) {
    await loadAgentOptions();
  }
  await loadNodeTypes();
});

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', handleBeforeUnload);
});

async function loadAgentOptions() {
  loadingOptions.value = true;
  try {
    const opts = (await getAdminAgentListAll()) || [];
    agentOptions.value = opts.map((o: any) => ({ label: o.name, value: o.id }));
  } catch {
    message.error('Agent 列表加载失败，请稍后重试');
  } finally {
    loadingOptions.value = false;
  }
}

watch(selectedAgentId, async (newId) => {
  if (newId) {
    agentDetailId.value = newId;
    await loadAgentDetail(newId);
  }
});

async function loadAgentDetail(id: number) {
  loadingAgent.value = true;
  try {
    const detail = await getAdminAgentById(id);
    if (!detail) return;
    agentId.value = detail.agentId;
    agentName.value = detail.name;
    setTabTitle(agentName.value);
    agentDescription.value = detail.description || '';
    agentStatus.value = detail.status ?? 1;
    currentVersionNumber.value = detail.currentVersion || '';
    savedInfoFingerprint.value = infoFingerprint.value;
    await loadVersions();
  } catch (error) {
    message.error('Agent 详情加载失败，请稍后重试');
    console.error('Failed to load agent detail', error);
  } finally {
    loadingAgent.value = false;
  }
}

async function loadVersions(preferredVersionId?: number) {
  if (!agentId.value) return;
  loadingVersions.value = true;
  try {
    const list = (await getVersionList(agentId.value)) || [];
    versionMap.value = {};
    versions.value = list.map((v) => {
      versionMap.value[v.id] = {
        versionNumber: v.versionNumber,
        status: v.status,
        description: v.description,
      };
      return {
        label: `${v.versionNumber} (${statusLabel(v.status)})`,
        value: v.id,
      };
    });
    if (
      preferredVersionId &&
      list.some((v) => v.id === preferredVersionId)
    ) {
      selectVersionId(preferredVersionId);
    } else {
      // Default to a draft: saving to a published version always fails on
      // the backend (`getDraftVersionOrThrow`). Fall back to the current
      // (active) version, then the latest one.
      const draft = list.find((v) => v.status === 0 /* DRAFT */);
      const current = currentVersionNumber.value
        ? list.find((v) => v.versionNumber === currentVersionNumber.value)
        : undefined;
      const lastVersion = list.at(-1);
      selectVersionId((draft ?? current ?? lastVersion)?.id ?? null);
    }
  } catch (error) {
    message.error('版本列表加载失败，请稍后重试');
    console.error('Failed to load versions', error);
  } finally {
    loadingVersions.value = false;
  }
}

function statusLabel(s: number): string {
  const labelMap: Record<number, string> = {
    0: $t('agent.versionListDraft'),
    1: $t('agent.versionListPublishedText'),
    2: $t('agent.versionListArchivedText'),
  };
  return labelMap[s] || String(s);
}

// --------------- Version switch ---------------

watch(selectedVersionId, async (newId, oldId) => {
  if (!newId) {
    formNodes.value = [];
    formEdges.value = [];
    canvasPositions.value = {};
    return;
  }
  if (suppressVersionSwitchConfirm.value > 0) {
    suppressVersionSwitchConfirm.value -= 1;
  } else if (isDirty.value && oldId) {
    // The router guard only blocks leaving the page, not switching versions.
    // Confirm first; on cancel, restore the previous selection.
    // oxlint-disable-next-line eslint/no-alert
    if (!window.confirm($t('agent.adminEditUnsavedConfirm'))) {
      selectVersionId(oldId);
      return;
    }
  }
  await loadGraph();
});

// --------------- New agent ---------------

async function handleCreateNewAgent() {
  if (!agentId.value || !agentName.value) {
    message.error($t('agent.adminEditFillRequired'));
    return;
  }
  try {
    const vo = await createAdminAgent({
      agentId: agentId.value,
      name: agentName.value,
      description: agentDescription.value,
      status: agentStatus.value,
    });
    message.success($t('agent.adminEditCreated'));
    agentDetailId.value = vo.id;
    isNew.value = false;
    savedInfoFingerprint.value = infoFingerprint.value;
    await router.replace({ path: route.path, query: { id: vo.id } });
    await loadAgentDetail(vo.id);
  } catch {
    message.error($t('agent.adminEditCreateFailed'));
  }
}

// --------------- Save agent info ---------------

async function handleSaveAgent() {
  if (!agentDetailId.value) return;
  try {
    await updateAdminAgent(agentDetailId.value, {
      agentId: agentId.value,
      name: agentName.value,
      description: agentDescription.value,
      status: agentStatus.value,
    });
    message.success($t('agent.adminEditSaveSuccess'));
    savedInfoFingerprint.value = infoFingerprint.value;
  } catch {
    message.error($t('agent.adminEditSaveFailed'));
  }
}

// --------------- Graph form ---------------

async function loadGraph() {
  if (!agentId.value || !selectedVersionId.value) return;
  const requestId = ++loadGraphRequestId;
  const versionId = selectedVersionId.value;
  loading.value = true;
  graphLoadFailed.value = false;
  graphLoadError.value = '';
  try {
    const detail = await getGraphConfig(agentId.value, versionId);
    if (requestId !== loadGraphRequestId) return;
    if (!detail?.graphConfig) {
      formNodes.value = [];
      formEdges.value = [];
      canvasPositions.value = {};
      startNode.value = '';
      endNode.value = '';
      savedGraphFingerprint.value = graphFingerprint.value;
      return;
    }
    const parsed = parseGraphConfig(detail.graphConfig);
    formNodes.value = parsed.formNodes;
    formEdges.value = parsed.formEdges;
    startNode.value = parsed.startNode;
    endNode.value = parsed.endNode;
    try {
      const rawCanvas = await getCanvasConfig(agentId.value, versionId);
      if (requestId !== loadGraphRequestId) return;
      const value =
        typeof rawCanvas === 'string'
          ? JSON.parse(rawCanvas || '{}')
          : rawCanvas;
      canvasPositions.value = value?.positions || {};
    } catch {
      // Canvas positions are auxiliary: keep the previous positions and
      // let the graph itself load; a failed canvas fetch must not wipe them.
      message.warning('画布位置加载失败，已保留当前布局');
    }
    savedGraphFingerprint.value = graphFingerprint.value;
  } catch (error) {
    if (requestId !== loadGraphRequestId) return;
    // Never reset the fingerprint or clear the canvas on failure: the
    // failed load is not an empty graph, and saving afterwards would
    // overwrite the real graph with an empty one.
    graphLoadFailed.value = true;
    graphLoadError.value = '图配置加载失败，当前画布为加载前的内容，请重试';
    message.error('图配置加载失败，请重试');
    console.error('Failed to load graph', error);
  } finally {
    if (requestId === loadGraphRequestId) loading.value = false;
  }
}

function buildGraphConfig(): AgentGraphApi.GraphConfigRequest {
  return serializeGraphConfig(
    agentName.value,
    formNodes.value,
    formEdges.value,
    startNode.value,
    endNode.value,
  );
}

async function handleSaveGraph() {
  if (!agentId.value || !selectedVersionId.value) return;
  if (!isDraftSelected.value) {
    message.error('当前版本不是草稿，无法保存；请先复制为草稿');
    return;
  }
  // Frontend check against the real node types: the backend graph validator
  // does not check nodeType, and the old tests used INPUT/OUTPUT, which are
  // not among the 13 built-in codes (e.g. LLM_CALL/OUTPUT_FORMAT).
  const knownTypes = new Set(nodeTypesMeta.value.map((nt) => nt.code));
  const unknown = formNodes.value.filter(
    (node) => node.nodeType && !knownTypes.has(node.nodeType),
  );
  if (unknown.length > 0) {
    message.error(
      `存在未知节点类型，无法保存：${unknown
        .map((node) => `${node.id}(${node.nodeType})`)
        .join('、')}`,
    );
    return;
  }
  saving.value = true;
  try {
    await updateGraphConfig(
      agentId.value,
      selectedVersionId.value,
      buildGraphConfig(),
    );
    // Two-step save: the graph and the canvas are separate writes. If the
    // canvas write fails, the graph is already saved — say so explicitly and
    // keep the canvas dirty so a retry only re-saves the canvas.
    try {
      await updateCanvasConfig(agentId.value, selectedVersionId.value, {
        positions: canvasPositions.value,
      });
    } catch {
      message.error('图已保存，但画布位置保存失败，请点击“保存 Graph”重试画布');
      return;
    }
    message.success($t('agent.adminEditGraphSaved'));
    savedGraphFingerprint.value = graphFingerprint.value;
  } catch {
    message.error($t('agent.adminEditGraphSaveFailed'));
  } finally {
    saving.value = false;
  }
}

async function handleValidate() {
  if (!agentId.value || !selectedVersionId.value) return;
  try {
    const result = await validateGraphConfig(
      agentId.value,
      selectedVersionId.value,
      buildGraphConfig(),
    );
    validationResult.value = result;
    showValidateResult.value = true;
  } catch {
    message.error('校验请求失败，请重试');
  }
}

// --------------- Node CRUD ---------------

function openAddNode() {
  const firstType = nodeTypesMeta.value[0];
  editingNode.value = {
    id: `node_${Date.now()}`,
    nodeName: firstType?.name || '',
    nodeType: firstType?.code || '',
    enabled: true,
    description: '',
    config: {},
    timeout: 30_000,
    retryCount: 0,
    retryInterval: 1000,
    errorStrategy: 'THROW',
    logLevel: 'INFO',
    properties: {},
  };
  isNewNode.value = true;
  showNodeModal.value = true;
}

function handleCanvasNodeSelect(node: AgentGraphApi.FormNode) {
  if (readonly.value) return;
  openEditNode(node);
}

function handleCanvasConnect(edge: AgentGraphApi.FormEdge) {
  if (edge.source === edge.target) {
    message.warning($t('agent.graphSelfConnection'));
    return;
  }
  if (formEdges.value.some((item) => item.id === edge.id)) {
    message.warning($t('agent.graphEdgeExists'));
    return;
  }
  if (edge.edgeType === 'conditional') {
    condEdgeSource.value = edge.source;
    condEdgeTarget.value = edge.target;
    condEdgeType.value = '';
    condEdgeMapping.value = '';
    condEdgeIsDefault.value = false;
    editingEdgeId.value = '';
    isNewCondEdge.value = true;
    showCondEdgeModal.value = true;
    loadCondEdgeIntentOptions();
    return;
  }
  formEdges.value.push(edge);
}

function handleCanvasEdgeSelect(edge: AgentGraphApi.FormEdge) {
  if (readonly.value) return;
  editingEdgeId.value = edge.id;
  if (edge.edgeType === 'conditional') {
    condEdgeSource.value = edge.source;
    condEdgeTarget.value = edge.target;
    condEdgeType.value = edge.conditionType || '';
    condEdgeMapping.value = edge.conditionMapping || '';
    condEdgeIsDefault.value = edge.isDefault === true;
    isNewCondEdge.value = false;
    showCondEdgeModal.value = true;
    loadCondEdgeIntentOptions();
  } else {
    edgeSource.value = edge.source;
    edgeTarget.value = edge.target;
    isNewEdge.value = false;
    showEdgeModal.value = true;
  }
}

function handleCanvasPositions(
  positions: Record<string, { x: number; y: number }>,
) {
  canvasPositions.value = positions;
}

function openEditNode(node: AgentGraphApi.FormNode) {
  editingNode.value = { ...node, config: { ...node.config } };
  isNewNode.value = false;
  showNodeModal.value = true;
}

function confirmNode() {
  if (isNewNode.value) {
    formNodes.value.push({ ...editingNode.value });
  } else {
    const idx = formNodes.value.findIndex((n) => n.id === editingNode.value.id);
    if (idx !== -1) formNodes.value[idx] = { ...editingNode.value };
  }
  showNodeModal.value = false;
}

function deleteEditingNode() {
  if (isNewNode.value) return;
  handleDeleteNode(editingNode.value.id);
  showNodeModal.value = false;
}

function handleDeleteNode(id: string) {
  formNodes.value = formNodes.value.filter((n) => n.id !== id);
  // Also remove related edges
  formEdges.value = formEdges.value.filter(
    (e) => e.source !== id && e.target !== id,
  );
}

// --------------- Normal Edge CRUD ---------------

function confirmEdge() {
  if (!edgeSource.value || !edgeTarget.value) {
    message.warning($t('agent.adminEditSelectSourceAndTarget'));
    return;
  }
  const id = `${edgeSource.value}->${edgeTarget.value}`;
  const edge = {
    id,
    source: edgeSource.value,
    target: edgeTarget.value,
    edgeType: 'normal',
  } satisfies AgentGraphApi.FormEdge;
  if (
    formEdges.value.some(
      (item) => item.id === id && item.id !== editingEdgeId.value,
    )
  ) {
    message.warning($t('agent.graphNormalEdgeExists'));
    return;
  }
  if (isNewEdge.value) {
    formEdges.value.push(edge);
  } else {
    const index = formEdges.value.findIndex(
      (item) => item.id === editingEdgeId.value,
    );
    if (index !== -1) formEdges.value.splice(index, 1, edge);
  }
  showEdgeModal.value = false;
}

// --------------- Conditional Edge CRUD ---------------

function confirmCondEdge() {
  if (!condEdgeSource.value || !condEdgeTarget.value) {
    message.warning($t('agent.adminEditSelectSourceAndTarget'));
    return;
  }
  // A conditional edge needs exactly one of default target / mapping.
  if (!condEdgeIsDefault.value && !condEdgeMapping.value) {
    message.warning('条件连线需要选择默认目标或填写映射值（二选一）');
    return;
  }
  const suffix = condEdgeIsDefault.value
    ? 'cond_default'
    : `cond_${condEdgeMapping.value}`;
  const id = `${condEdgeSource.value}->${condEdgeTarget.value}__${suffix}`;
  const edge = {
    id,
    source: condEdgeSource.value,
    target: condEdgeTarget.value,
    edgeType: 'conditional',
    conditionType: condEdgeType.value,
    conditionMapping: condEdgeIsDefault.value
      ? undefined
      : condEdgeMapping.value,
    isDefault: condEdgeIsDefault.value,
  } satisfies AgentGraphApi.FormEdge;
  if (
    isNewCondEdge.value &&
    formEdges.value.some((item) => item.id === edge.id)
  ) {
    message.warning($t('agent.graphConditionalEdgeExists'));
    return;
  }
  // Same source + same mapping pointing at a different target is a duplicate
  // route, not a new edge.
  if (
    isNewCondEdge.value &&
    !condEdgeIsDefault.value &&
    formEdges.value.some(
      (item) =>
        item.edgeType === 'conditional' &&
        item.source === edge.source &&
        item.conditionMapping === edge.conditionMapping &&
        item.target !== edge.target,
    )
  ) {
    message.warning('相同映射已存在指向其他目标的连线，请先删除旧连线');
    return;
  }
  if (
    isNewCondEdge.value &&
    condEdgeIsDefault.value &&
    formEdges.value.some(
      (item) =>
        item.edgeType === 'conditional' &&
        item.source === edge.source &&
        item.isDefault === true,
    )
  ) {
    message.warning('该节点已有默认目标连线');
    return;
  }
  if (isNewCondEdge.value) {
    formEdges.value.push(edge);
  } else {
    const index = formEdges.value.findIndex(
      (item) => item.id === editingEdgeId.value,
    );
    if (index !== -1) formEdges.value.splice(index, 1, edge);
  }
  showCondEdgeModal.value = false;
}

// --------------- Edge delete ---------------

function handleDeleteEdge(id: string) {
  formEdges.value = formEdges.value.filter((e) => e.id !== id);
}

function deleteEditingEdge() {
  if (editingEdgeId.value) handleDeleteEdge(editingEdgeId.value);
  showEdgeModal.value = false;
  showCondEdgeModal.value = false;
}

// --------------- Version operations ---------------

async function handleCreateVersion() {
  if (!agentId.value || !newVersionNumber.value) return;
  try {
    const created = await createVersion(agentId.value, {
      versionNumber: newVersionNumber.value,
      description: newVersionDesc.value,
    });
    message.success($t('agent.adminEditVersionCreated'));
    showCreateVersion.value = false;
    newVersionNumber.value = '';
    newVersionDesc.value = '';
    await loadVersions(created?.id);
  } catch {
    message.error($t('agent.adminEditVersionCreateFailed'));
  }
}

/** Copy the selected (non-draft) version into a new draft for editing. */
async function handleCopyAsDraft() {
  if (!agentId.value || !selectedVersionId.value || !selectedVersionInfo.value)
    return;
  if (copyingDraft.value) return;
  copyingDraft.value = true;
  try {
    const created = await copyVersion(
      agentId.value,
      selectedVersionId.value,
      {
        versionNumber: `${selectedVersionInfo.value.versionNumber}-draft`,
        description: `复制自 ${selectedVersionInfo.value.versionNumber}`,
      },
    );
    message.success('已复制为草稿');
    await loadVersions(created?.id);
  } catch {
    message.error('复制为草稿失败，请检查版本号是否已存在后重试');
  } finally {
    copyingDraft.value = false;
  }
}

async function handlePublish() {
  if (!agentId.value || !selectedVersionId.value) return;
  const info = selectedVersionInfo.value;
  if (info && info.status === 1 /* PUBLISHED */) {
    message.warning($t('agent.adminEditVersionAlreadyPublished'));
    return;
  }
  try {
    await publishVersion(agentId.value, selectedVersionId.value);
    message.success($t('agent.adminEditVersionPublished'));
    await loadVersions(selectedVersionId.value);
  } catch {
    message.error($t('agent.adminEditVersionPublishFailed'));
  }
}

async function handleActivate() {
  if (!agentId.value || !selectedVersionId.value) return;
  const activatedId = selectedVersionId.value;
  try {
    await activateVersion(agentId.value, selectedVersionId.value);
    message.success($t('agent.adminEditVersionActivated'));
    // Refresh so the “当前生效版” marker and the version list reflect the
    // new active version, and keep the activated version selected.
    currentVersionNumber.value =
      selectedVersionInfo.value?.versionNumber ?? currentVersionNumber.value;
    await loadVersions(activatedId);
  } catch {
    message.error($t('agent.adminEditVersionActivateFailed'));
  }
}

async function handleArchive() {
  if (!agentId.value || !selectedVersionId.value) return;
  try {
    await archiveVersion(agentId.value, selectedVersionId.value);
    message.success($t('agent.adminEditVersionArchived'));
    await loadVersions(selectedVersionId.value);
  } catch {
    message.error($t('agent.adminEditVersionArchiveFailed'));
  }
}

async function handleDeleteVersion() {
  if (!agentId.value || !selectedVersionId.value) return;
  try {
    await deleteVersion(agentId.value, selectedVersionId.value);
    message.success($t('agent.adminEditVersionDeleted'));
    selectedVersionId.value = null;
    await loadVersions();
  } catch {
    message.error($t('agent.adminEditVersionDeleteFailed'));
  }
}

async function loadNodeTypes() {
  try {
    nodeTypesMeta.value = (await getNodeTypes()) || [];
  } catch {
    message.error('节点类型加载失败，节点类型校验将不可用，请稍后重试');
  }
}

function onBack() {
  router.push({ path: '/app-studio/agents' });
}

function openDebug() {
  const definition: AgentApi.AgentDefinition = {
    agentId: agentId.value,
    description: agentDescription.value,
    name: agentName.value,
  };
  debugModalApi.setData(definition).open();
}
</script>

<template>
  <Page auto-content-height>
    <div class="flex h-full flex-col gap-3 p-4">
      <!-- Top bar -->
      <NSpace align="center">
        <NButton @click="onBack">{{ $t('agent.adminEditBackToList') }}</NButton>
        <span v-if="agentDetailId" class="text-lg font-semibold">{{
          agentName || $t('agent.adminEditLoading')
        }}</span>
        <span v-else-if="isNew" class="text-lg font-semibold">{{
          $t('agent.adminEditAddAgent')
        }}</span>
        <span v-else class="text-lg font-semibold">{{
          $t('agent.adminEditAgentManage')
        }}</span>
        <div class="flex-1"></div>
        <NTag
          v-if="readonly && agentDetailId"
          :bordered="false"
          type="info"
          size="small"
        >
          {{ $t('agent.adminEditReadOnly') }}
        </NTag>
      </NSpace>

      <!-- Agent selector (direct entry without id) -->
      <div v-if="!agentDetailId && !isNew" class="flex items-center gap-2 p-4">
        <span class="text-sm font-medium whitespace-nowrap">{{
          $t('agent.adminEditSelectAgent')
        }}</span>
        <NSelect
          v-model:value="selectedAgentId"
          :loading="loadingOptions"
          :options="agentOptions"
          class="w-[320px]"
          :placeholder="$t('agent.adminEditSelectAgentPlaceholder')"
          @update:value="(val: any) => (selectedAgentId = val)"
        />
      </div>

      <!-- New agent form (isNew mode) -->
      <div v-if="isNew" class="max-w-[480px] space-y-3">
        <AgentBasicInfo
          v-model:agent-id="agentId"
          v-model:name="agentName"
          v-model:description="agentDescription"
          v-model:status="agentStatus"
          :save-label="$t('agent.adminEditCreateAgent')"
          :status-options="statusOptions"
          @save="handleCreateNewAgent"
        />
      </div>

      <NSpin v-if="agentDetailId" :show="loadingAgent">
        <div class="editor-workspace flex flex-1 gap-4 overflow-hidden">
          <!-- Left: Agent Info + Version Control -->
          <div class="editor-sidebar flex-shrink-0 overflow-y-auto space-y-3">
            <!-- Agent Info Section -->
            <NCollapse :default-expanded-names="['info']">
              <NCollapseItem name="info">
                <template #header>
                  <span>{{ $t('agent.adminEditBasicInfo') }}</span>
                </template>
                <AgentBasicInfo
                  v-model:agent-id="agentId"
                  v-model:name="agentName"
                  v-model:description="agentDescription"
                  v-model:status="agentStatus"
                  agent-id-disabled
                  :readonly="readonly"
                  :save-label="$t('agent.adminEditSaveInfo')"
                  :status-options="statusOptions"
                  @save="handleSaveAgent"
                />
              </NCollapseItem>
            </NCollapse>

            <!-- Version Control Section -->
            <NCollapse :default-expanded-names="['version']">
              <NCollapseItem name="version">
                <template #header>
                  <span>{{ $t('agent.adminEditVersionManagement') }}</span>
                </template>
                <AgentVersionManager
                  v-model:selected-version-id="selectedVersionId"
                  v-model:show-create="showCreateVersion"
                  v-model:new-version-number="newVersionNumber"
                  v-model:new-version-description="newVersionDesc"
                  :loading="loadingVersions"
                  :readonly="readonly"
                  :selected-info="selectedVersionInfo"
                  :status-label="statusLabel"
                  :versions="versions"
                  :current-version="currentVersionNumber"
                  :copying-draft="copyingDraft"
                  @activate="handleActivate"
                  @archive="handleArchive"
                  @create="handleCreateVersion"
                  @delete="handleDeleteVersion"
                  @publish="handlePublish"
                  @copy-draft="handleCopyAsDraft"
                />
              </NCollapseItem>
            </NCollapse>
          </div>

          <!-- Right: visual graph editor -->
          <div class="flex flex-1 flex-col overflow-hidden rounded border">
            <!-- Graph editor toolbar -->
            <NSpace align="center" class="border-b p-2">
              <span class="text-sm font-medium">
                {{ $t('agent.adminEditGraphEditor') }}
                <span v-if="selectedVersionInfo">
                  {{ $t('agent.adminEditVersionPrefix') }}
                  {{ selectedVersionInfo.versionNumber }}
                </span>
                <span v-else class="text-gray-400">{{
                  $t('agent.adminEditSelectVersionHint')
                }}</span>
              </span>
              <div class="flex-1"></div>
              <NButton
                :disabled="!selectedVersionId"
                size="small"
                @click="handleValidate"
              >
                {{ $t('agent.adminEditValidate') }}
              </NButton>
              <NButton
                :disabled="!agentId || isDirty"
                size="small"
                @click="openDebug"
              >
                {{ $t('agent.adminEditDebug') }}
              </NButton>
              <NButton
                v-if="!readonly"
                :disabled="!selectedVersionId || !isDraftSelected"
                :loading="saving"
                size="small"
                type="primary"
                @click="handleSaveGraph"
              >
                {{ $t('agent.adminEditSaveGraph') }}
              </NButton>
              <span
                v-if="
                  selectedVersionId && !isDraftSelected && !readonly
                "
                class="text-xs text-amber-600"
              >
                当前版本不是草稿，无法保存；请先复制为草稿
              </span>
            </NSpace>

            <div
              v-if="graphLoadFailed"
              class="flex items-center gap-2 border-b bg-red-50 px-2 py-1 text-xs text-red-600"
            >
              <span>{{ graphLoadError }}</span>
              <NButton size="tiny" type="error" @click="loadGraph">
                重试加载
              </NButton>
            </div>

            <!-- Form content area -->
            <div
              v-if="!selectedVersionId"
              class="flex flex-1 items-center justify-center"
            >
              <NEmpty
                :description="$t('agent.adminEditSelectVersionForGraph')"
              />
            </div>
            <NSpin v-else :show="loading" class="flex-1">
              <div class="flex-1 space-y-4 overflow-auto p-3">
                <!-- Start/End node selectors -->
                <NSpace align="center" wrap>
                  <NSelect
                    v-model:value="startNode"
                    :options="nodeOptions"
                    :disabled="readonly"
                    :placeholder="$t('agent.adminEditStartNode')"
                    class="node-selector"
                    clearable
                  />
                  <NSelect
                    v-model:value="endNode"
                    :options="nodeOptions"
                    :disabled="readonly"
                    :placeholder="$t('agent.adminEditEndNode')"
                    class="node-selector"
                    clearable
                  />
                </NSpace>

                <div
                  class="h-[480px] overflow-hidden rounded border bg-slate-50"
                >
                  <AgentFlowCanvas
                    :nodes="formNodes"
                    :edges="formEdges"
                    :positions="canvasPositions"
                    :readonly="readonly"
                    @add-node="openAddNode"
                    @select-node="handleCanvasNodeSelect"
                    @select-edge="handleCanvasEdgeSelect"
                    @connect="handleCanvasConnect"
                    @update-positions="handleCanvasPositions"
                  />
                </div>
              </div>
            </NSpin>
          </div>
        </div>
      </NSpin>
    </div>

    <!-- Add/Edit Node Modal -->
    <NModal
      v-model:show="showNodeModal"
      preset="card"
      :title="
        isNewNode
          ? $t('agent.adminEditAddNodeModal')
          : $t('agent.adminEditEditNodeModal')
      "
      class="w-[92vw] max-w-[480px]"
    >
      <NodeForm
        v-model:node-data="editingNode"
        :node-type-meta="nodeTypesMeta"
      />
      <template #footer>
        <NSpace justify="end">
          <NButton
            v-if="!isNewNode && !readonly"
            type="error"
            @click="deleteEditingNode"
          >
            {{ $t('agent.nodeDelete') }}
          </NButton>
          <NButton @click="showNodeModal = false">
            {{ $t('agent.adminEditCancel') }}
          </NButton>
          <NButton type="primary" @click="confirmNode">
            {{ $t('agent.adminEditConfirm') }}
          </NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- Add Normal Edge Modal -->
    <NModal
      v-model:show="showEdgeModal"
      preset="card"
      :title="$t('agent.adminEditAddEdgeModal')"
      class="w-[92vw] max-w-[420px]"
    >
      <NForm label-placement="top">
        <NFormItem :label="$t('agent.adminEditSourceNode')">
          <NSelect
            v-model:value="edgeSource"
            :options="nodeOptions"
            :placeholder="$t('agent.adminEditSourceNodePlaceholder')"
          />
        </NFormItem>
        <NFormItem :label="$t('agent.adminEditTargetNode')">
          <NSelect
            v-model:value="edgeTarget"
            :options="nodeOptions"
            :placeholder="$t('agent.adminEditTargetNodePlaceholder')"
          />
        </NFormItem>
      </NForm>
      <template #footer>
        <NSpace justify="end">
          <NButton
            v-if="!isNewEdge && !readonly"
            type="error"
            @click="deleteEditingEdge"
          >
            {{ $t('agent.edgeDelete') }}
          </NButton>
          <NButton @click="showEdgeModal = false">
            {{ $t('agent.adminEditCancel') }}
          </NButton>
          <NButton type="primary" @click="confirmEdge">
            {{ $t('agent.adminEditConfirm') }}
          </NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- Add Conditional Edge Modal -->
    <NModal
      v-model:show="showCondEdgeModal"
      preset="card"
      :title="$t('agent.adminEditAddCondEdgeModal')"
      class="w-[92vw] max-w-[480px]"
    >
      <NForm label-placement="top">
        <NFormItem :label="$t('agent.adminEditSourceNode')">
          <NSelect
            v-model:value="condEdgeSource"
            :options="nodeOptions"
            :placeholder="$t('agent.adminEditSourceNodePlaceholder')"
          />
        </NFormItem>
        <NFormItem :label="$t('agent.adminEditTargetNode')">
          <NSelect
            v-model:value="condEdgeTarget"
            :options="nodeOptions"
            :placeholder="$t('agent.adminEditTargetNodePlaceholder')"
          />
        </NFormItem>
        <NFormItem :label="$t('agent.adminEditConditionType')">
          <NInput
            v-model:value="condEdgeType"
            :placeholder="$t('agent.adminEditConditionTypePlaceholder')"
          />
        </NFormItem>
        <NFormItem :label="$t('agent.adminEditMappingValue')">
          <NSelect
            v-model:value="condEdgeMapping"
            :disabled="condEdgeIsDefault"
            :options="condEdgeIntentOptions"
            :placeholder="$t('agent.adminEditMappingValuePlaceholder')"
            :clearable="true"
            filterable
          />
        </NFormItem>
        <NFormItem>
          <NCheckbox v-model:checked="condEdgeIsDefault">
            {{ $t('agent.adminEditDefaultTarget') }}
          </NCheckbox>
        </NFormItem>
      </NForm>
      <template #footer>
        <NSpace justify="end">
          <NButton
            v-if="!isNewCondEdge && !readonly"
            type="error"
            @click="deleteEditingEdge"
          >
            {{ $t('agent.edgeDelete') }}
          </NButton>
          <NButton @click="showCondEdgeModal = false">
            {{ $t('agent.adminEditCancel') }}
          </NButton>
          <NButton type="primary" @click="confirmCondEdge">
            {{ $t('agent.adminEditConfirm') }}
          </NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- Validation Result Modal -->
    <NModal
      v-model:show="showValidateResult"
      preset="card"
      :title="$t('agent.adminEditValidationResult')"
      class="w-[92vw] max-w-[480px]"
    >
      <ValidateResult :result="validationResult" />
    </NModal>
    <DebugModal />
  </Page>
</template>

<style scoped>
.editor-sidebar {
  width: 23.75rem;
}

.node-selector {
  width: min(100%, 12.5rem);
}

@media (max-width: 1023px) {
  .editor-workspace {
    flex-direction: column;
    overflow: auto;
  }

  .editor-sidebar {
    width: 100%;
    overflow: visible;
  }

  .editor-workspace > :last-child {
    min-height: 38rem;
  }
}

@media (max-width: 639px) {
  .node-selector {
    width: 100%;
  }
}
</style>
