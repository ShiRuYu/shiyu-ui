<script setup lang="ts">
import type { DataTableColumns, UploadCustomRequestOptions } from 'naive-ui';

import type {
  DocumentVersion,
  KnowledgeDocument,
} from '#/features/knowledge/api';

import {
  computed,
  h,
  markRaw,
  onMounted,
  onUnmounted,
  reactive,
  ref,
  watch,
} from 'vue';
import { useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';

import {
  NAlert,
  NButton,
  NCard,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NInput,
  NModal,
  NSelect,
  NSpace,
  NTabPane,
  NTabs,
  NTag,
  NUpload,
  useMessage,
} from 'naive-ui';
import { storeToRefs } from 'pinia';

import { useAccessStore } from '@vben/stores';

import { dialog } from '#/adapter/naive';
import {
  deleteDocument,
  getDocuments,
  getDocumentVersions,
  getKnowledgeDocument,
  getKnowledgeDocumentRelations,
  getKnowledgePoint,
  getKnowledgePointIdsByDocument,
  getKnowledgePoints,
  importDocumentFromUrl,
  previewDocument,
  replaceKnowledgeDocumentPoints,
  replaceKnowledgeDocumentRelations,
  rollbackDocument,
  transitionDocument,
  uploadDocument,
} from '#/features/knowledge/api';
import {
  useGuardedRequest,
  usePagedList,
} from '#/features/knowledge/composables';
import { lifecycleStatusOptions } from '#/features/knowledge/model/status';
import KnowledgeEmptyState from '#/features/knowledge/ui/knowledge-empty-state.vue';
import KnowledgeSpaceHeader from '#/features/knowledge/ui/knowledge-space-header.vue';
import KnowledgeStatusTag from '#/features/knowledge/ui/knowledge-status-tag.vue';
import { formatBackendDateTime } from '#/features/knowledge/utils/date';
import { useKnowledgeStore } from '#/store';

const message = useMessage();
const router = useRouter();
const store = useKnowledgeStore();
const { activeSpaceId } = storeToRefs(store);
const accessStore = useAccessStore();
const canEditDocument = computed(() =>
  accessStore.accessCodes.includes('knowledge:edit'),
);
const canDeleteDocument = computed(() =>
  accessStore.accessCodes.includes('knowledge:document:delete'),
);
const rows = ref<KnowledgeDocument[]>([]);
const { clampPage, pagination, total } = usePagedList();
const keyword = ref('');
const lifecycleStatus = ref<string>();
const loading = ref(false);
const loadError = ref('');
// 三组相互独立的请求各用一个守卫，替代手写的 disposed + latestXxxRequest。
const loadGuard = useGuardedRequest();
const detailGuard = useGuardedRequest();
const pointGuard = useGuardedRequest();
let disposed = false;
interface ActiveUpload {
  cancelling: boolean;
  controller: AbortController;
  id: string;
  name: string;
  percent: number;
}
const activeUploads = ref<ActiveUpload[]>([]);
const uploading = computed(() => activeUploads.value.length > 0);
const drawer = ref(false);
const versions = ref<DocumentVersion[]>([]);
const selected = ref<KnowledgeDocument>();
const selectedPointIds = ref<number[]>([]);
const relationType = ref('RELATED');
const pointOptions = ref<Array<{ label: string; value: number }>>([]);
const pointOptionsLoading = ref(false);
const relationSaving = ref(false);
const documentRelations = ref<
  Array<{ documentId: number; relationType: string }>
>([]);
const documentOptions = ref<Array<{ label: string; value: number }>>([]);
const documentOptionsTruncated = ref(false);
const urlImportVisible = ref(false);
const urlImporting = ref(false);
const importUrl = ref('');
const importTitle = ref('');
const uploadRef = ref<InstanceType<typeof NUpload>>();
const documentTypeLabels: Record<string, string> = {
  ARTICLE: '文章',
  MANUAL: '手册',
  POLICY: '制度',
  REFERENCE: '参考资料',
};

async function load() {
  const requestId = loadGuard.nextRequest();
  const spaceId = activeSpaceId.value;
  if (!spaceId) {
    rows.value = [];
    total.value = 0;
    loadError.value = '';
    return;
  }
  loading.value = true;
  loadError.value = '';
  try {
    const result = await getDocuments(spaceId, {
      keyword: keyword.value.trim() || undefined,
      lifecycleStatus: lifecycleStatus.value,
      pageNum: pagination.page,
      pageSize: pagination.pageSize,
    });
    if (!loadGuard.isCurrent(requestId)) return;
    rows.value = result.items;
    total.value = result.total;
    // 删到页末或切空间后不把用户停在空页上。
    if (clampPage()) {
      await load();
      return;
    }
  } catch {
    if (!loadGuard.isCurrent(requestId)) return;
    loadError.value = '文档列表加载失败，请稍后重试';
  } finally {
    if (loadGuard.isCurrent(requestId)) loading.value = false;
  }
}
function search() {
  pagination.page = 1;
  load();
}
async function upload({
  file,
  onError,
  onFinish,
  onProgress,
}: UploadCustomRequestOptions) {
  const spaceId = activeSpaceId.value;
  if (!spaceId || !file.file) return;
  const currentFile = file.file;
  const activeUpload = reactive<ActiveUpload>({
    cancelling: false,
    controller: markRaw(new AbortController()),
    id: file.id,
    name: currentFile.name,
    percent: 0,
  });
  activeUploads.value.push(activeUpload);
  onProgress({ percent: 0 });
  try {
    const result = await uploadDocument(
      spaceId,
      currentFile,
      (percent) => {
        activeUpload.percent = percent;
        onProgress({ percent });
      },
      activeUpload.controller.signal,
    );
    if (disposed) return;
    onProgress({ percent: 100 });
    onFinish();
    if (result.duplicate) message.warning('检测到重复文件，已复用已有内容');
    else if (result.jobId)
      message.success(`文档已加入处理队列，任务 #${result.jobId}`);
    else message.success('文档上传成功');
    await load();
  } catch (error) {
    onError();
    if (!disposed) {
      if (activeUpload.controller.signal.aborted) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          message.info('已取消上传');
        } else {
          message.error('取消上传失败，请稍后重试');
        }
      } else if (error instanceof Error && error.message.includes('200 MB')) {
        message.error(error.message);
      } else {
        message.error(
          currentFile.size > 10 * 1024 * 1024
            ? '上传中断，重新选择同一文件可继续上传'
            : '文档上传失败，请稍后重试',
        );
      }
    }
  } finally {
    activeUploads.value = activeUploads.value.filter(
      (item) => item !== activeUpload,
    );
  }
}
function cancelUpload(activeUpload: ActiveUpload) {
  activeUpload.cancelling = true;
  activeUpload.controller.abort('user-cancel');
}
async function action(
  row: KnowledgeDocument,
  actionName: 'approve' | 'archive' | 'publish' | 'reject' | 'submit',
) {
  try {
    await transitionDocument(row.id, actionName);
    if (disposed) return;
    message.success('文档状态已更新');
    await load();
  } catch {
    if (!disposed) message.error('文档状态更新失败，请稍后重试');
  }
}
async function showDetail(row: KnowledgeDocument) {
  const requestId = detailGuard.nextRequest();
  const spaceId = activeSpaceId.value;
  if (!spaceId) return;
  // 先清空上一个文档的详情态，避免新文档打开时残留旧数据。
  versions.value = [];
  selectedPointIds.value = [];
  documentRelations.value = [];
  documentOptions.value = [];
  documentOptionsTruncated.value = false;
  pointOptions.value = [];
  selected.value = row;
  drawer.value = true;
  try {
    const [documentVersions, pointIds, relations] = await Promise.all([
      getDocumentVersions(row.id),
      getKnowledgePointIdsByDocument(row.id),
      getKnowledgeDocumentRelations(row.id),
    ]);
    if (!detailGuard.isCurrent(requestId)) return;
    versions.value = documentVersions;
    selectedPointIds.value = pointIds;
    documentRelations.value = relations.map((item) => ({
      documentId: item.targetDocumentId,
      relationType: item.relationType,
    }));
    const documentPage = await getDocuments(spaceId, {
      pageNum: 1,
      pageSize: 100,
    });
    if (!detailGuard.isCurrent(requestId)) return;
    const options = documentPage.items
      .filter((item) => item.id !== row.id)
      .map((item) => ({ label: item.title, value: item.id }));
    // 已关联但不在前 100 条里的文档，按 id 逐个补齐（与 searchPointOptions 同款做法）。
    const missingIds = documentRelations.value
      .map((item) => item.documentId)
      .filter((id) => !options.some((option) => option.value === id));
    if (missingIds.length > 0) {
      const missing = await Promise.all(
        missingIds.map((id) => getKnowledgeDocument(id)),
      );
      options.push(
        ...missing.map((document) => ({
          label: document.title,
          value: document.id,
        })),
      );
    }
    if (!detailGuard.isCurrent(requestId)) return;
    documentOptions.value = options;
    documentOptionsTruncated.value =
      documentPage.total > documentPage.items.length;
    await searchPointOptions('');
  } catch {
    if (detailGuard.isCurrent(requestId)) {
      message.error('文档详情加载失败，请稍后重试');
    }
  }
}
async function searchPointOptions(keyword: string) {
  const requestId = pointGuard.nextRequest();
  const spaceId = activeSpaceId.value;
  if (!spaceId) return;
  pointOptionsLoading.value = true;
  try {
    const result = await getKnowledgePoints(spaceId, {
      keyword: keyword.trim() || undefined,
      pageNum: 1,
      pageSize: 50,
    });
    const options = result.items.map((point) => ({
      label: `[${point.code}] ${point.name}`,
      value: point.id,
    }));
    const missingIds = selectedPointIds.value.filter(
      (id) => !options.some((option) => option.value === id),
    );
    if (missingIds.length > 0) {
      const missing = await Promise.all(
        missingIds.map((id) => getKnowledgePoint(id)),
      );
      options.push(
        ...missing.map((point) => ({
          label: `[${point.code}] ${point.name}`,
          value: point.id,
        })),
      );
    }
    if (!pointGuard.isCurrent(requestId)) return;
    pointOptions.value = options;
  } catch {
    if (pointGuard.isCurrent(requestId)) {
      message.error('知识点选项加载失败，请稍后重试');
    }
  } finally {
    if (pointGuard.isCurrent(requestId)) {
      pointOptionsLoading.value = false;
    }
  }
}
async function savePointRelations() {
  if (!selected.value) return;
  const documentId = selected.value.id;
  const pointIds = [...selectedPointIds.value];
  relationSaving.value = true;
  try {
    await replaceKnowledgeDocumentPoints(
      documentId,
      pointIds,
      relationType.value,
    );
    if (disposed) return;
    message.success('文档关联知识点已更新');
  } catch {
    if (!disposed) message.error('文档关联知识点保存失败，请稍后重试');
  } finally {
    if (!disposed) relationSaving.value = false;
  }
}

async function saveDocumentRelations() {
  if (!selected.value) return;
  const documentId = selected.value.id;
  const relations = documentRelations.value.map((item) => ({ ...item }));
  relationSaving.value = true;
  try {
    await replaceKnowledgeDocumentRelations(documentId, relations);
    if (disposed) return;
    message.success('document relation updated');
  } catch {
    if (!disposed) message.error('文档关联保存失败，请稍后重试');
  } finally {
    if (!disposed) relationSaving.value = false;
  }
}

function updateDocumentSelection(ids: number[]) {
  documentRelations.value = ids.map((id) => ({
    documentId: id,
    relationType:
      documentRelations.value.find((item) => item.documentId === id)
        ?.relationType || 'RELATED_TO',
  }));
}
async function importFromUrl() {
  const spaceId = activeSpaceId.value;
  if (!spaceId || !importUrl.value.trim()) {
    message.warning('请输入要导入的 URL');
    return;
  }
  urlImporting.value = true;
  try {
    const result = await importDocumentFromUrl(
      spaceId,
      importUrl.value.trim(),
      importTitle.value.trim() || undefined,
    );
    if (disposed) return;
    message.success(
      result.duplicate
        ? '检测到重复网页，已复用已有文档'
        : '网页已加入处理队列',
    );
    urlImportVisible.value = false;
    importUrl.value = '';
    importTitle.value = '';
    await load();
  } catch {
    if (!disposed) message.error('网页导入失败，请稍后重试');
  } finally {
    if (!disposed) urlImporting.value = false;
  }
}
async function rollback(versionId: number) {
  const document = selected.value;
  if (!document) return;
  dialog.warning({
    title: '回滚文档版本',
    content: '回滚后会生成新的当前版本，并重新触发相关处理流程，是否继续？',
    negativeText: '取消',
    positiveText: '确认回滚',
    onPositiveClick: async () => {
      try {
        await rollbackDocument(document.id, versionId);
        if (disposed) return;
        message.success('已回滚到指定版本');
        await Promise.all([load(), showDetail(document)]);
      } catch {
        if (!disposed) message.error('文档回滚失败，请稍后重试');
      }
    },
  });
}
async function preview(row: KnowledgeDocument) {
  try {
    const blob = await previewDocument(row.id);
    if (disposed) return;
    const url = URL.createObjectURL(blob);
    const win = window.open(url, '_blank', 'noopener');
    if (!win) {
      URL.revokeObjectURL(url);
      message.error('浏览器拦截了预览窗口，请允许弹出窗口后重试');
      return;
    }
    // 新窗口加载完成后再回收 URL；加载失败或窗口未触发 load 时用兜底定时回收。
    win.addEventListener('load', () => URL.revokeObjectURL(url), {
      once: true,
    });
    window.setTimeout(() => URL.revokeObjectURL(url), 300_000);
  } catch {
    if (!disposed) message.error('文档预览失败，请稍后重试');
  }
}
function remove(row: KnowledgeDocument) {
  dialog.warning({
    title: '删除文档',
    content: `确认删除“${row.title}”吗？该文档的版本和索引内容也会被移除。`,
    negativeText: '取消',
    positiveText: '删除',
    onPositiveClick: async () => {
      try {
        await deleteDocument(row.id);
        if (disposed) return;
        message.success('文档已删除');
        await load();
      } catch {
        if (!disposed) message.error('文档删除失败，请稍后重试');
      }
    },
  });
}
const columns: DataTableColumns<KnowledgeDocument> = [
  {
    key: 'title',
    minWidth: 260,
    title: '文档',
    render: (row) =>
      h('div', [
        h(
          'button',
          { class: 'font-medium text-primary', onClick: () => showDetail(row) },
          row.title,
        ),
        h(
          'div',
          { class: 'mt-1 text-xs text-muted-foreground' },
          `${documentTypeLabels[row.docType] || row.docType} · ${((row.fileSize ?? 0) / 1024).toFixed(1)} KB`,
        ),
      ]),
  },
  {
    key: 'parseStatus',
    title: '解析状态',
    width: 110,
    render: (row) => h(KnowledgeStatusTag, { value: row.parseStatus }),
  },
  {
    key: 'lifecycleStatus',
    title: '生命周期',
    width: 110,
    render: (row) => h(KnowledgeStatusTag, { value: row.lifecycleStatus }),
  },
  {
    key: 'updateTime',
    title: '更新时间',
    width: 180,
    render: (row) => formatBackendDateTime(row.updateTime),
  },
  {
    key: 'actions',
    title: '操作',
    width: 290,
    render: (row) =>
      h(
        NSpace,
        { size: 6 },
        {
          default: () =>
            [
              h(
                NButton,
                { size: 'small', onClick: () => showDetail(row) },
                { default: () => '详情' },
              ),
              row.lifecycleStatus === 'DRAFT' &&
                canEditDocument.value &&
                h(
                  NButton,
                  { size: 'small', onClick: () => action(row, 'submit') },
                  { default: () => '提交审核' },
                ),
              row.lifecycleStatus === 'REVIEWING' &&
                canEditDocument.value &&
                h(
                  NButton,
                  {
                    size: 'small',
                    type: 'primary',
                    onClick: () => action(row, 'approve'),
                  },
                  { default: () => '通过' },
                ),
              row.lifecycleStatus === 'REVIEWING' &&
                canEditDocument.value &&
                h(
                  NButton,
                  { size: 'small', onClick: () => action(row, 'reject') },
                  { default: () => '驳回' },
                ),
              row.lifecycleStatus !== 'PUBLISHED' &&
                row.parseStatus === 'READY' &&
                canEditDocument.value &&
                h(
                  NButton,
                  { size: 'small', onClick: () => action(row, 'publish') },
                  { default: () => '发布' },
                ),
              row.lifecycleStatus === 'PUBLISHED' &&
                canEditDocument.value &&
                h(
                  NButton,
                  { size: 'small', onClick: () => action(row, 'archive') },
                  { default: () => '归档' },
                ),
              canDeleteDocument.value &&
                h(
                  NButton,
                  { size: 'small', type: 'error', onClick: () => remove(row) },
                  { default: () => '删除' },
                ),
            ].filter(Boolean),
        },
      ),
  },
];
watch(activeSpaceId, () => {
  pagination.page = 1;
  void load();
});

onMounted(async () => {
  try {
    await store.loadSpaces();
    if (!disposed) await load();
  } catch {
    if (!disposed) loadError.value = '知识空间加载失败，请稍后重试';
  }
});

onUnmounted(() => {
  disposed = true;
  loadGuard.dispose();
  detailGuard.dispose();
  pointGuard.dispose();
});
</script>

<template>
  <Page
    title="文档中心"
    description="集中完成文档导入、解析、审核、发布和版本管理。"
  >
    <KnowledgeSpaceHeader
      :loading="loading"
      show-import
      @refresh="load"
      @import="uploadRef?.openOpenFileDialog()"
    />
    <NAlert v-if="loadError" type="warning" :bordered="false">
      {{ loadError }}
    </NAlert>
    <NCard :bordered="false">
      <div class="flex flex-wrap justify-between gap-3">
        <div class="flex flex-wrap gap-2">
          <NInput
            v-model:value="keyword"
            clearable
            class="w-72"
            placeholder="搜索文档标题"
            @keyup.enter="search"
          />
          <NSelect
            v-model:value="lifecycleStatus"
            clearable
            class="w-36"
            placeholder="生命周期"
            :options="lifecycleStatusOptions"
            @update:value="search"
          />
          <NButton @click="search">查询</NButton>
        </div>
        <div class="flex gap-2">
          <NButton @click="router.push('/knowledge-center/index')">
            查看处理任务
          </NButton>
          <NButton :disabled="!activeSpaceId" @click="urlImportVisible = true">
            导入网页 URL
          </NButton>
          <NUpload
            ref="uploadRef"
            :custom-request="upload"
            :show-file-list="false"
            multiple
          >
            <NButton
              type="primary"
              :loading="uploading"
              :disabled="!activeSpaceId"
            >
              选择文件导入
            </NButton>
          </NUpload>
        </div>
      </div>
      <div v-if="activeUploads.length" class="mt-4 space-y-2">
        <div
          v-for="item in activeUploads"
          :key="item.id"
          class="flex items-center justify-between gap-3 text-sm"
        >
          <span class="min-w-0 truncate"
            >{{ item.name }} · {{ item.percent }}%</span
          >
          <NButton
            size="small"
            :disabled="item.cancelling || item.percent >= 99"
            @click="cancelUpload(item)"
          >
            {{
              item.cancelling
                ? '正在取消'
                : item.percent >= 99
                  ? '正在完成'
                  : '取消上传'
            }}
          </NButton>
        </div>
      </div>
      <NDataTable
        v-if="rows.length || loading"
        class="mt-5"
        remote
        :bordered="false"
        :columns="columns"
        :data="rows"
        :loading="loading"
        :pagination="{
          page: pagination.page,
          pageSize: pagination.pageSize,
          itemCount: total,
          showSizePicker: true,
          pageSizes: [10, 20, 50],
          onChange: (page: number) => {
            pagination.page = page;
            load();
          },
          onUpdatePageSize: (size: number) => {
            pagination.pageSize = size;
            pagination.page = 1;
            load();
          },
        }"
      />
      <KnowledgeEmptyState
        v-else
        :description="
          activeSpaceId ? '当前空间暂无文档' : '请先选择或创建知识空间'
        "
        :action-text="activeSpaceId ? '导入第一份文档' : undefined"
        @action="uploadRef?.openOpenFileDialog()"
      />
    </NCard>

    <NModal
      v-model:show="urlImportVisible"
      preset="card"
      title="导入网页 URL"
      style="width: min(560px, 94vw)"
    >
      <div class="space-y-4">
        <NInput
          v-model:value="importUrl"
          placeholder="https://example.com/policy.html"
        />
        <NInput
          v-model:value="importTitle"
          placeholder="可选：自定义文档标题"
        />
        <div class="text-xs text-muted-foreground">
          仅允许访问公开的 HTTP/HTTPS 地址，单个网页最大 200 MB。
        </div>
      </div>
      <template #footer>
        <div class="flex justify-end gap-2">
          <NButton @click="urlImportVisible = false">取消</NButton>
          <NButton
            type="primary"
            :loading="urlImporting"
            @click="importFromUrl"
          >
            开始导入
          </NButton>
        </div>
      </template>
    </NModal>

    <NDrawer v-model:show="drawer" :width="620">
      <NDrawerContent title="文档详情" closable>
        <template v-if="selected">
          <div class="mb-4">
            <div class="text-lg font-semibold">{{ selected.title }}</div>
            <div class="mt-2 flex gap-2">
              <KnowledgeStatusTag
                :value="selected.parseStatus"
              /><KnowledgeStatusTag :value="selected.lifecycleStatus" />
            </div>
          </div>
          <NTabs>
            <NTabPane name="info" tab="基本信息">
              <div class="grid gap-3 text-sm">
                <div>
                  <span class="text-muted-foreground">来源：</span
                  >{{ selected.source || '-' }}
                </div>
                <div>
                  <span class="text-muted-foreground">类型：</span
                  >{{ selected.mimeType || '-' }}
                </div>
                <NButton class="mt-2" @click="preview(selected)">
                  预览文档
                </NButton>
              </div>
            </NTabPane>
            <NTabPane name="versions" tab="版本历史">
              <div v-if="versions.length" class="divide-y">
                <div
                  v-for="version in versions"
                  :key="version.id"
                  class="flex items-center justify-between gap-3 py-3"
                >
                  <div>
                    <b
                      >v{{ version.versionNo ?? '-' }} ·
                      {{ version.title || '未命名版本' }}</b
                    >
                    <div class="mt-1 flex gap-2">
                      <NTag size="small">{{ version.mimeType || '-' }}</NTag
                      ><KnowledgeStatusTag :value="version.parseStatus" />
                    </div>
                  </div>
                  <NButton size="small" @click="rollback(version.id)">
                    回滚到此版本
                  </NButton>
                </div>
              </div>
              <KnowledgeEmptyState v-else description="暂无版本记录" />
            </NTabPane>
            <NTabPane name="points" tab="关联知识点">
              <div class="space-y-3">
                <NSelect
                  v-model:value="selectedPointIds"
                  multiple
                  filterable
                  remote
                  clearable
                  :options="pointOptions"
                  :loading="pointOptionsLoading"
                  placeholder="搜索并选择当前空间的知识点"
                  @search="searchPointOptions"
                />
                <NSelect
                  v-model:value="relationType"
                  :options="[
                    { label: '相关资料', value: 'RELATED' },
                    { label: '来源文档', value: 'SOURCE' },
                    { label: '支持说明', value: 'SUPPORTS' },
                    { label: '主要来源', value: 'PRIMARY_SOURCE' },
                    { label: '参考资料', value: 'REFERENCE' },
                  ]"
                  placeholder="选择关联语义"
                />
                <div class="text-xs text-muted-foreground">
                  关联是可选的，不影响文档解析、发布和检索；用于来源追溯和知识图谱导航。
                </div>
                <NButton
                  type="primary"
                  :loading="relationSaving"
                  @click="savePointRelations"
                >
                  保存关联
                </NButton>
              </div>
            </NTabPane>
            <NTabPane name="documents" tab="文档关联">
              <div class="space-y-3">
                <div
                  v-for="relation in documentRelations"
                  :key="relation.documentId"
                  class="flex items-center gap-2"
                >
                  <NTag class="max-w-48 truncate">
                    {{
                      documentOptions.find(
                        (item) => item.value === relation.documentId,
                      )?.label || relation.documentId
                    }}
                  </NTag>
                  <NSelect
                    v-model:value="relation.relationType"
                    class="flex-1"
                    :options="[
                      { label: '引用', value: 'REFERENCES' },
                      { label: '替代', value: 'SUPERSEDES' },
                      { label: '派生', value: 'DERIVED_FROM' },
                      { label: '翻译', value: 'TRANSLATION_OF' },
                      { label: '重复', value: 'DUPLICATE_OF' },
                      { label: '相关', value: 'RELATED_TO' },
                    ]"
                  />
                </div>
                <NSelect
                  multiple
                  :value="documentRelations.map((item) => item.documentId)"
                  :options="documentOptions"
                  placeholder="选择关联文档"
                  @update:value="updateDocumentSelection"
                />
                <div
                  v-if="documentOptionsTruncated"
                  class="text-xs text-warning"
                >
                  文档超过 100 条，仅展示前 100 条；已关联的文档会按 ID
                  补齐显示。
                </div>
                <NButton
                  type="primary"
                  :loading="relationSaving"
                  @click="saveDocumentRelations"
                >
                  保存文档关联
                </NButton>
              </div>
            </NTabPane>
          </NTabs>
        </template>
      </NDrawerContent>
    </NDrawer>
  </Page>
</template>
