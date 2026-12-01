<script setup lang="ts">
import type {
  AiAppSummary,
  AiAppVersionSummary,
  ToolApproval,
} from '#/features/agent/api';

import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import {
  NAlert,
  NButton,
  NCard,
  NEmpty,
  NInput,
  NList,
  NListItem,
  NSelect,
  NSpace,
  NTag,
  useMessage,
} from 'naive-ui';

import {
  getApprovalRemainingMs,
  listRunApprovals,
  listRuntimeApps,
  listRuntimeAppVersions,
} from '#/features/agent/api';
import { chatStream } from '#/features/conversation';
import { PlatformWorkspaceShell } from '#/shared';

const notice = useMessage();
const route = useRoute();
const router = useRouter();
const apps = ref<AiAppSummary[]>([]);
const versions = ref<AiAppVersionSummary[]>([]);
const selectedAppId = ref<string>();
const selectedVersionId = ref<string>();
const prompt = ref('');
const output = ref('');
const running = ref(false);
const loadError = ref(false);
const versionError = ref(false);
const runId = ref('');
const approvals = ref<ToolApproval[]>([]);
const approvalsError = ref(false);
const nowMs = ref(Date.now());
let countdownTimer: ReturnType<typeof setInterval> | undefined;
/** Streamed output is buffered and flushed at most every 120ms, capped. */
const MAX_OUTPUT_CHARS = 100_000;
const OUTPUT_FLUSH_MS = 120;
let outputChunks: string[] = [];
let outputChars = 0;
const outputTruncated = ref(false);
let outputFlushTimer: ReturnType<typeof setTimeout> | undefined;
let disposed = false;
let latestAppRequest = 0;
let latestVersionRequest = 0;
const publishedVersions = computed(() =>
  versions.value.filter((version) => version.status === 'PUBLISHED'),
);
const executableAppCount = computed(
  () => apps.value.filter((app) => app.publishedVersionId).length,
);

async function loadApps() {
  const requestId = ++latestAppRequest;
  try {
    loadError.value = false;
    const loadedApps =
      (await listRuntimeApps())?.filter((app) => app.status !== 'ARCHIVED') ??
      [];
    if (disposed || requestId !== latestAppRequest) return;
    apps.value = loadedApps;
    const requestedAppId =
      typeof route.query.appId === 'string' ? route.query.appId : undefined;
    selectedAppId.value = apps.value.some((app) => app.id === requestedAppId)
      ? requestedAppId
      : apps.value[0]?.id;
    if (selectedAppId.value) await loadVersions(selectedAppId.value);
  } catch {
    if (disposed || requestId !== latestAppRequest) return;
    loadError.value = true;
  }
}

async function loadVersions(appId: string) {
  const requestId = ++latestVersionRequest;
  versionError.value = false;
  versions.value = [];
  selectedVersionId.value = undefined;
  try {
    // Keep drafts visible so users can understand why an App is not yet
    // executable. The API still enforces that only the published version runs.
    const loadedVersions = (await listRuntimeAppVersions(appId)) ?? [];
    if (disposed || requestId !== latestVersionRequest) return;
    versions.value = loadedVersions;
    const published = loadedVersions.find(
      (version) => version.status === 'PUBLISHED',
    );
    selectedVersionId.value = (published ?? loadedVersions[0])?.id;
  } catch {
    if (disposed || requestId !== latestVersionRequest) return;
    versions.value = [];
    selectedVersionId.value = undefined;
    versionError.value = true;
  }
}

function flushOutput() {
  outputFlushTimer = undefined;
  output.value = outputChunks.join('');
}

function pushOutput(chunk: string) {
  if (!chunk) return;
  const room = MAX_OUTPUT_CHARS - outputChars;
  if (room <= 0) {
    outputTruncated.value = true;
    return;
  }
  const kept = chunk.slice(0, room);
  outputChunks.push(kept);
  outputChars += kept.length;
  if (chunk.length > room) outputTruncated.value = true;
  if (outputFlushTimer === undefined) {
    outputFlushTimer = setTimeout(flushOutput, OUTPUT_FLUSH_MS);
  }
}

function formatRemaining(ms: number): string {
  if (Number.isNaN(ms)) return '—';
  if (ms <= 0) return '已过期';
  const seconds = Math.ceil(ms / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function approvalRemaining(approval: ToolApproval): number {
  return getApprovalRemainingMs(approval, nowMs.value);
}

async function loadApprovals() {
  if (!runId.value) return;
  try {
    approvalsError.value = false;
    approvals.value = (await listRunApprovals(runId.value)) ?? [];
  } catch {
    approvalsError.value = true;
  }
}

async function execute() {
  if (!selectedAppId.value || !prompt.value.trim() || running.value) return;
  const version = versions.value.find(
    (item) => item.id === selectedVersionId.value,
  );
  if (!version || version.status !== 'PUBLISHED') {
    notice.warning('当前版本尚未发布，请先在 App Studio 发布后再执行');
    return;
  }
  running.value = true;
  output.value = '';
  outputChunks = [];
  outputChars = 0;
  outputTruncated.value = false;
  runId.value = '';
  approvals.value = [];
  approvalsError.value = false;
  try {
    const id = await chatStream(
      {
        prompt: prompt.value.trim(),
        appId: selectedAppId.value,
        appVersionId: selectedVersionId.value,
        sceneType: 'agent',
      },
      (chunk) => {
        pushOutput(chunk);
      },
    );
    runId.value = id ?? '';
    flushOutput();
    await loadApprovals();
  } catch {
    flushOutput();
    notice.error('Agent 执行失败，请查看运行轨迹');
  } finally {
    running.value = false;
  }
}

watch(
  () => route.query.appId,
  (value) => {
    if (!apps.value.length) return;
    const requestedAppId = typeof value === 'string' ? value : undefined;
    const nextAppId = apps.value.some((app) => app.id === requestedAppId)
      ? requestedAppId
      : apps.value[0]?.id;
    if (nextAppId === selectedAppId.value) return;
    selectedAppId.value = nextAppId;
    if (nextAppId) {
      void loadVersions(nextAppId);
    } else {
      latestVersionRequest += 1;
      versions.value = [];
      selectedVersionId.value = undefined;
    }
  },
);

onMounted(() => {
  void loadApps();
  countdownTimer = setInterval(() => {
    nowMs.value = Date.now();
  }, 1000);
});

onUnmounted(() => {
  disposed = true;
  latestAppRequest += 1;
  latestVersionRequest += 1;
  if (countdownTimer !== undefined) clearInterval(countdownTimer);
  if (outputFlushTimer !== undefined) clearTimeout(outputFlushTimer);
});
</script>
<template>
  <PlatformWorkspaceShell
    eyebrow="AI Workspace / Agent"
    title="Agent 执行工作区"
    description="选择已发布的 AI App，查看执行状态、工具审批和可恢复的运行轨迹。"
    mode="builder"
    :metrics="[
      {
        label: '可运行 App',
        value: String(executableAppCount),
        tone: executableAppCount ? 'success' : 'warning',
      },
      {
        label: '运行状态',
        value: running ? '执行中' : '就绪',
        tone: running ? 'warning' : 'success',
      },
      { label: '已发布版本', value: String(publishedVersions.length) },
    ]"
  >
    <NSpace vertical size="large" class="agent-form">
      <NAlert v-if="loadError" type="warning" :bordered="false">
        App 列表加载失败，请检查权限或 Runtime 服务。
      </NAlert>
      <NAlert v-if="versionError" type="warning" :bordered="false">
        版本列表加载失败，请稍后重试。
      </NAlert>
      <NAlert
        v-else-if="
          selectedAppId && versions.length && !publishedVersions.length
        "
        type="warning"
        :bordered="false"
        title="当前 App 还没有可执行版本"
      >
        草稿版本已显示在下方，但运行时只接受 Published 版本。请先补充 Agent
        绑定并发布版本。
        <NButton
          text
          type="primary"
          @click="
            router.push({
              path: '/app-studio/apps/edit',
              query: { id: selectedAppId },
            })
          "
        >
          去 App Studio 发布
        </NButton>
      </NAlert>
      <NEmpty
        v-else-if="selectedAppId && !versions.length"
        description="该 App 暂无版本，请先在 App Studio 创建版本"
      />
      <NSelect
        v-model:value="selectedAppId"
        :options="apps.map((app) => ({ label: app.name, value: app.id }))"
        placeholder="选择已发布 App"
        @update:value="(value) => value && loadVersions(value)"
      />
      <NSelect
        v-model:value="selectedVersionId"
        :options="
          versions.map((version) => ({
            label: `${version.version} · ${version.status === 'PUBLISHED' ? '已发布' : version.status === 'DRAFT' ? '草稿（不可执行）' : '已归档'}`,
            value: version.id,
            disabled: version.status === 'ARCHIVED',
          }))
        "
        placeholder="选择 App Version"
      />
      <NInput
        v-model:value="prompt"
        type="textarea"
        :autosize="{ minRows: 4, maxRows: 10 }"
        placeholder="输入 Agent 任务"
      />
      <NButton
        type="primary"
        :loading="running"
        :disabled="
          !selectedAppId ||
          !selectedVersionId ||
          !prompt.trim() ||
          !publishedVersions.some((version) => version.id === selectedVersionId)
        "
        @click="execute"
      >
        开始执行
      </NButton>
      <NCard v-if="output" size="small" title="执行输出">
        <pre class="output">{{ output }}</pre>
        <div v-if="outputTruncated" class="mt-2 text-xs text-amber-600">
          内容过长，已截断显示（仅保留前 {{ MAX_OUTPUT_CHARS }} 字）
        </div>
      </NCard>
      <NCard v-if="runId" size="small" title="运行信息">
        <div class="text-sm">运行 ID：{{ runId }}</div>
        <div v-if="approvalsError" class="mt-2 text-xs text-red-500">
          审批状态加载失败
          <NButton text type="primary" size="tiny" @click="loadApprovals">
            重试
          </NButton>
        </div>
        <NList v-else-if="approvals.length" class="mt-2">
          <NListItem v-for="approval in approvals" :key="approval.id">
            <span>
              {{ approval.toolName }} ·
              <NTag :bordered="false" size="small">
                {{ approval.status }}
              </NTag>
              <span v-if="approval.expiresAt" class="ml-2 text-xs">
                {{
                  approvalRemaining(approval) <= 0
                    ? '已过期'
                    : `审批剩余 ${formatRemaining(approvalRemaining(approval))}`
                }}
              </span>
            </span>
          </NListItem>
        </NList>
        <div v-else class="mt-2 text-xs text-gray-500">本次运行无待审批工具</div>
      </NCard>
      <NEmpty v-else description="选择 App 和版本后输入任务开始执行" />
    </NSpace>
    <template #side>
      <h3>运行约束</h3>
      <NList bordered>
        <NListItem>
          <NTag type="success" size="small">Published</NTag>
          只有已发布版本可以执行
        </NListItem>
        <NListItem>工具调用需要按风险审批</NListItem>
        <NListItem>所有步骤写入 Runtime Trace</NListItem>
      </NList>
    </template>
  </PlatformWorkspaceShell>
</template>

<style scoped>
.agent-form {
  width: 100%;
  max-width: 720px;
}

.output {
  margin: 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
</style>
