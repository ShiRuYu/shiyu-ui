<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';

import {
  NAlert,
  NButton,
  NCard,
  NForm,
  NFormItem,
  NInput,
  NSelect,
  NSpace,
  NSpin,
} from 'naive-ui';

import { message } from '#/adapter/naive';
import { getAdminAgentListAll, getAdminAgentPage } from '#/features/agent';
import {
  createRuntimeApp,
  createRuntimeAppVersion,
  getGraphConfig,
  getVersionList,
  listRuntimeApps,
  listRuntimeAppVersions,
  publishRuntimeAppVersion,
  validateGraphConfig,
} from '#/features/agent';

const configPlaceholder = '{"executionType":"AGENT","agentId":"..."}';
const route = useRoute();
const router = useRouter();
const loading = ref(false);
const saving = ref(false);
const loadError = ref('');
const appId = ref(typeof route.query.id === 'string' ? route.query.id : '');
const versions = ref<
  Array<{
    configJson?: string;
    createTime?: string;
    id: string;
    status: string;
    version: string;
  }>
>([]);
const agentOptions = ref<Array<{ label: string; value: string }>>([]);
let disposed = false;
let latestLoadRequest = 0;
const form = reactive({
  name: '',
  description: '',
  version: '0.1.0',
  agentId: '',
  configJson: '{\n  "executionType": "AGENT"\n}',
});

const isNew = computed(() => route.query.new === 'true' || !appId.value);

function resetForm() {
  Object.assign(form, {
    name: '',
    description: '',
    version: '0.1.0',
    agentId: agentOptions.value[0]?.value ?? '',
    configJson: '{\n  "executionType": "AGENT"\n}',
  });
  versions.value = [];
}

async function loadApp(targetId = appId.value) {
  const requestId = ++latestLoadRequest;
  if (!targetId) {
    loading.value = false;
    return;
  }
  loading.value = true;
  loadError.value = '';
  try {
    const apps = (await listRuntimeApps()) ?? [];
    if (disposed || requestId !== latestLoadRequest) return;
    const app = apps.find((item) => item.id === targetId);
    if (!app) {
      loadError.value = '未找到该 App，可能已被删除或无权访问';
      return;
    }
    form.name = app.name;
    form.description = app.description || '';
    const loadedVersions = (await listRuntimeAppVersions(targetId)) ?? [];
    if (disposed || requestId !== latestLoadRequest) return;
    versions.value = loadedVersions;
    const latest = pickLatestVersion(loadedVersions);
    if (latest?.version) form.version = nextVersion(latest.version);
    if (latest?.configJson) {
      form.configJson = latest.configJson;
      try {
        const config = JSON.parse(latest.configJson) as { agentId?: string };
        form.agentId = config.agentId ?? '';
      } catch {
        // Keep the server value in the editor so the user can correct it.
      }
    }
  } catch {
    if (disposed || requestId !== latestLoadRequest) return;
    loadError.value = 'App 详情加载失败，请稍后重试';
  } finally {
    if (!disposed && requestId === latestLoadRequest) loading.value = false;
  }
}

async function loadAgents() {
  try {
    const agents = (await getAdminAgentListAll()) as Array<{
      agentId?: string;
      name?: string;
      status?: number;
    }>;
    if (disposed) return;
    agentOptions.value = (agents ?? [])
      .filter((agent) => agent.agentId && agent.status !== 0)
      .map((agent) => ({
        label: `${agent.name || agent.agentId} · ${agent.agentId}`,
        value: agent.agentId as string,
      }));
    if (!form.agentId) form.agentId = agentOptions.value[0]?.value ?? '';
  } catch {
    // Agent binding remains editable through the JSON config if the registry
    // is unavailable.
    message.warning('Agent 列表加载失败，可在配置 JSON 中手动绑定 Agent');
  }
}

function nextVersion(value: string) {
  const match = value.match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!match) return value;
  return `${match[1]}.${match[2]}.${Number(match[3]) + 1}`;
}

function parseSemver(value: string): null | number[] {
  const match = value.match(/^v?(\d+)\.(\d+)\.(\d+)$/);
  return match ? match.slice(1).map(Number) : null;
}

/** Latest version by semantic version, then createdAt — never `list[0]`. */
function pickLatestVersion(
  list: Array<{
    configJson?: string;
    createTime?: string;
    id: string;
    status: string;
    version: string;
  }>,
) {
  return [...list].sort((a, b) => {
    const semA = parseSemver(a.version);
    const semB = parseSemver(b.version);
    if (semA && semB) {
      for (let index = 0; index < 3; index += 1) {
        // parseSemver always yields 3 groups, but indexed access is
        // `number | undefined` under noUncheckedIndexedAccess.
        const partA = semA[index] ?? 0;
        const partB = semB[index] ?? 0;
        if (partA !== partB) return partB - partA;
      }
    }
    return (b.createTime ?? '').localeCompare(a.createTime ?? '');
  })[0];
}

/**
 * Validate the bound Agent's graph through the backend before publishing.
 * Fail-closed: any lookup/validation failure blocks the publish instead of
 * stamping a PASS the server would trust. Returns the published (or
 * current) version the check ran against.
 */
async function validateAgentGraph(agentId: string): Promise<void> {
  const versions = (await getVersionList(agentId)) ?? [];
  let target = versions.find((v) => v.status === 1 /* PUBLISHED */);
  if (!target) {
    const page = await getAdminAgentPage({ page: 1, pageSize: 100 });
    const agent = (page?.items ?? []).find((a) => a.agentId === agentId);
    target = versions.find((v) => v.versionNumber === agent?.currentVersion);
  }
  if (!target) {
    throw new Error('未找到该 Agent 的已发布版本，无法校验图配置');
  }
  const detail = await getGraphConfig(agentId, target.id);
  if (!detail?.graphConfig) {
    throw new Error('该 Agent 版本没有图配置，无法发布');
  }
  const result = await validateGraphConfig(
    agentId,
    target.id,
    detail.graphConfig as never,
  );
  if (!result?.valid) {
    throw new Error(
      `Agent 图校验未通过：${(result?.errors ?? []).join('；') || '未知原因'}`,
    );
  }
}

function buildConfig(config: Record<string, unknown>, graphValidated = false) {
  config.executionType = config.executionType ?? 'AGENT';
  if (form.agentId) {
    config.agentId = form.agentId;
    // `validation.graph` is only ever set to PASS here, after
    // `validateAgentGraph` really passed. Never inject a PASS for an
    // unvalidated graph: the backend trusts this field at publish time.
    if (graphValidated) {
      const validation =
        config.validation && typeof config.validation === 'object'
          ? (config.validation as Record<string, unknown>)
          : {};
      validation.graph = 'PASS';
      config.validation = validation;
    }
  }
  return JSON.stringify(config, null, 2);
}

async function submit(publish = false) {
  if (saving.value) return;
  if (!form.name.trim()) {
    message.warning('请输入 App 名称');
    return;
  }
  let configJson: string;
  let graphValidated = false;
  try {
    const config: unknown = JSON.parse(form.configJson);
    if (!config || typeof config !== 'object' || Array.isArray(config)) {
      message.error('配置 JSON 必须是对象');
      return;
    }
    if (publish && form.agentId) {
      try {
        await validateAgentGraph(form.agentId);
        graphValidated = true;
      } catch (error) {
        message.error(
          error instanceof Error
            ? error.message
            : 'Agent 图校验失败，无法发布',
        );
        return;
      }
    }
    configJson = buildConfig(config as Record<string, unknown>, graphValidated);
  } catch {
    message.error('配置 JSON 格式不正确');
    return;
  }
  saving.value = true;
  const creating = !appId.value;
  try {
    if (!appId.value) {
      const app = await createRuntimeApp({
        name: form.name.trim(),
        description: form.description.trim(),
      });
      appId.value = app.id;
    }
    const createdVersion = await createRuntimeAppVersion(appId.value, {
      version: form.version.trim() || '0.1.0',
      configJson,
    });
    if (publish) {
      await publishRuntimeAppVersion(appId.value, createdVersion.id);
      message.success(creating ? 'App 创建并发布成功' : '版本创建并发布成功');
    } else {
      message.success(
        creating ? 'App 创建成功，当前为草稿版本' : '版本草稿已保存',
      );
    }
    await router.push('/app-studio/apps');
  } catch {
    message.error(
      publish
        ? '发布失败，请确认已绑定有效 Agent 且配置校验通过'
        : '保存失败，请检查权限或配置后重试',
    );
  } finally {
    if (!disposed) saving.value = false;
  }
}

watch(
  () => route.query.id,
  (value) => {
    const nextId = typeof value === 'string' ? value : '';
    if (nextId === appId.value) return;
    appId.value = nextId;
    latestLoadRequest += 1;
    loadError.value = '';
    resetForm();
    void loadApp(nextId);
  },
);

onMounted(() => {
  void loadAgents();
  void loadApp();
});

onUnmounted(() => {
  disposed = true;
  latestLoadRequest += 1;
});
</script>

<template>
  <Page :title="isNew ? '创建 AI App' : '编辑 AI App'" auto-content-height>
    <NCard :bordered="false" class="app-editor">
      <NAlert v-if="loadError" type="error" :title="loadError" />
      <NSpin v-else-if="loading" size="small" />
      <NForm v-else label-placement="top" @submit.prevent="submit(false)">
        <NFormItem label="App 名称" required>
          <NInput v-model:value="form.name" placeholder="例如：企业知识助手" />
        </NFormItem>
        <NFormItem label="描述">
          <NInput
            v-model:value="form.description"
            type="textarea"
            :rows="3"
            placeholder="说明这个 App 的用途和边界"
          />
        </NFormItem>
        <NFormItem label="版本号" required>
          <NInput v-model:value="form.version" placeholder="0.1.0" />
        </NFormItem>
        <NFormItem label="绑定 Agent" required>
          <NSelect
            v-model:value="form.agentId"
            :options="agentOptions"
            clearable
            filterable
            placeholder="选择可执行的 Agent"
          />
        </NFormItem>
        <NFormItem label="运行配置 JSON" required>
          <NInput
            v-model:value="form.configJson"
            type="textarea"
            :rows="12"
            :placeholder="configPlaceholder"
          />
        </NFormItem>
        <NSpace justify="end">
          <NButton @click="router.push('/app-studio/apps')">取消</NButton>
          <NButton :loading="saving" @click="submit(false)">
            {{ isNew ? '保存草稿' : '保存新草稿' }}
          </NButton>
          <NButton type="primary" :loading="saving" @click="submit(true)">
            {{ isNew ? '创建并发布' : '保存并发布' }}
          </NButton>
        </NSpace>
      </NForm>
    </NCard>
  </Page>
</template>

<style scoped>
.app-editor {
  max-width: 900px;
}
</style>
