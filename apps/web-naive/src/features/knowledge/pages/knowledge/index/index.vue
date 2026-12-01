<script setup lang="ts">
import type { DataTableColumns } from 'naive-ui';

import type {
  EmbeddedRuntimeStatus,
  IngestionJob,
  JobStatus,
} from '#/features/knowledge/api';

import {
  computed,
  h,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue';

import { Page } from '@vben/common-ui';

import {
  NAlert,
  NButton,
  NCard,
  NDataTable,
  NDescriptions,
  NDescriptionsItem,
  NDrawer,
  NDrawerContent,
  NProgress,
  NSelect,
  NSwitch,
  useMessage,
} from 'naive-ui';
import { storeToRefs } from 'pinia';

import { dialog } from '#/adapter/naive';
import {
  cancelJob,
  getEmbeddedRuntimeStatus,
  getJobs,
  rebuildSpaceIndex,
  retryJob,
} from '#/features/knowledge/api';
import {
  getStageLabel,
  jobStatusOptions,
} from '#/features/knowledge/model/status';
import { usePagedList } from '#/features/knowledge/composables';
import KnowledgeEmptyState from '#/features/knowledge/ui/knowledge-empty-state.vue';
import KnowledgeSpaceHeader from '#/features/knowledge/ui/knowledge-space-header.vue';
import KnowledgeStatusTag from '#/features/knowledge/ui/knowledge-status-tag.vue';
import { formatBackendDateTime } from '#/features/knowledge/utils/date';
import { useKnowledgeStore } from '#/store';

const message = useMessage();
const store = useKnowledgeStore();
const { activeSpaceId } = storeToRefs(store);
const jobs = ref<IngestionJob[]>([]);
const runtime = ref<EmbeddedRuntimeStatus>();
const loading = ref(false);
const rebuilding = ref(false);
const status = ref<JobStatus>();
const autoRefresh = ref(true);
const detail = ref<IngestionJob>();
const drawer = ref(false);
const { clampPage, pagination, total } = usePagedList();
const runningCount = ref(0);
const failedCount = ref(0);
const loadError = ref('');
let timer: ReturnType<typeof setInterval> | undefined;
let disposed = false;
let latestLoadRequest = 0;
const failed = computed(() => failedCount.value);
const running = computed(() => runningCount.value);

async function load(silent = false) {
  await loadInternal(silent);
}

async function loadInternal(silent = false) {
  const requestId = ++latestLoadRequest;
  const spaceId = activeSpaceId.value;
  if (!activeSpaceId.value) {
    loading.value = false;
    jobs.value = [];
    total.value = 0;
    runningCount.value = 0;
    failedCount.value = 0;
    loadError.value = '';
    return;
  }
  if (!silent) loading.value = true;
  if (!silent) loadError.value = '';
  try {
    const [jobPage, runtimeStatus, pendingPage, runningPage, failedPage] =
      await Promise.all([
        getJobs({
          pageNum: pagination.page,
          pageSize: pagination.pageSize,
          spaceId,
          status: status.value,
        }),
        getEmbeddedRuntimeStatus(),
        getJobs({
          pageNum: 1,
          pageSize: 1,
          spaceId,
          status: 'PENDING',
        }),
        getJobs({
          pageNum: 1,
          pageSize: 1,
          spaceId,
          status: 'RUNNING',
        }),
        getJobs({
          pageNum: 1,
          pageSize: 1,
          spaceId,
          status: 'FAILED',
        }),
      ]);
    if (
      disposed ||
      requestId !== latestLoadRequest ||
      activeSpaceId.value !== spaceId
    ) {
      return;
    }
    jobs.value = jobPage.items;
    total.value = jobPage.total;
    runningCount.value = pendingPage.total + runningPage.total;
    failedCount.value = failedPage.total;
    runtime.value = runtimeStatus;
    // 删到页末后不把用户停在空页上。
    if (clampPage()) {
      await loadInternal(silent);
      return;
    }
  } catch {
    if (
      !disposed &&
      requestId === latestLoadRequest &&
      activeSpaceId.value === spaceId
    ) {
      loadError.value = '任务与运行状态加载失败，请稍后重试';
      if (!silent) message.error(loadError.value);
    }
  } finally {
    if (!disposed && requestId === latestLoadRequest) loading.value = false;
  }
}
function rebuild() {
  const spaceId = activeSpaceId.value;
  if (!spaceId) return;
  dialog.warning({
    title: '重建当前空间索引',
    content: '重建会创建后台任务，期间检索结果可能短暂使用旧索引。确认继续吗？',
    negativeText: '取消',
    positiveText: '提交重建',
    onPositiveClick: async () => {
      rebuilding.value = true;
      try {
        await rebuildSpaceIndex(spaceId);
        if (disposed || activeSpaceId.value !== spaceId) return;
        message.success('索引重建任务已提交');
        await load();
      } catch {
        if (!disposed) message.error('索引重建提交失败，请稍后重试');
      } finally {
        if (!disposed) rebuilding.value = false;
      }
    },
  });
}
async function retry(row: IngestionJob) {
  try {
    await retryJob(row.id);
    if (disposed) return;
    message.success(`任务 #${row.id} 已重新排队`);
    await load();
  } catch {
    if (!disposed) message.error('任务重试失败，请稍后重试');
  }
}
function cancel(row: IngestionJob) {
  dialog.warning({
    title: '取消任务',
    content: `确认取消任务 #${row.id} 吗？`,
    negativeText: '返回',
    positiveText: '确认取消',
    onPositiveClick: async () => {
      try {
        await cancelJob(row.id);
        if (disposed) return;
        message.success('任务已取消');
        await load();
      } catch {
        if (!disposed) message.error('任务取消失败，请稍后重试');
      }
    },
  });
}
function showDetail(row: IngestionJob) {
  detail.value = row;
  drawer.value = true;
}
const columns: DataTableColumns<IngestionJob> = [
  { key: 'id', title: '任务', width: 90, render: (row) => `#${row.id}` },
  {
    key: 'stage',
    title: '阶段',
    minWidth: 140,
    render: (row) => getStageLabel(row.stage),
  },
  {
    key: 'status',
    title: '状态',
    width: 110,
    render: (row) => h(KnowledgeStatusTag, { value: row.status }),
  },
  {
    key: 'attempts',
    title: '尝试',
    width: 90,
    render: (row) => `${row.attempts ?? 0}/${row.maxAttempts ?? 0}`,
  },
  {
    key: 'progress',
    title: '进度',
    minWidth: 180,
    render: (row) => {
      let progressStatus: 'default' | 'error' | 'success' = 'default';
      if (row.status === 'FAILED') progressStatus = 'error';
      if (row.status === 'SUCCEEDED') progressStatus = 'success';
      return h(NProgress, {
        percentage: row.progress ?? 0,
        status: progressStatus,
      });
    },
  },
  {
    key: 'actions',
    title: '操作',
    width: 190,
    render: (row) =>
      h(
        'div',
        { class: 'flex gap-2' },
        [
          h(
            NButton,
            { size: 'small', onClick: () => showDetail(row) },
            { default: () => '详情' },
          ),
          row.status === 'FAILED' &&
            h(
              NButton,
              { size: 'small', type: 'primary', onClick: () => retry(row) },
              { default: () => '重试' },
            ),
          ['PENDING', 'RUNNING'].includes(row.status) &&
            h(
              NButton,
              { size: 'small', onClick: () => cancel(row) },
              { default: () => '取消' },
            ),
        ].filter(Boolean),
      ),
  },
];
watch(activeSpaceId, () => void load());
watch(
  autoRefresh,
  (enabled) => {
    if (timer) clearInterval(timer);
    // 只在有运行中任务时轮询，没有时不发无意义的重复请求。
    timer = enabled
      ? setInterval(() => {
          if (runningCount.value > 0) void load(true);
        }, 5000)
      : undefined;
  },
  { immediate: true },
);
onMounted(async () => {
  try {
    await store.loadSpaces();
    if (!disposed) await load();
  } catch {
    if (!disposed) {
      loadError.value = '知识空间加载失败，请稍后重试';
      message.error(loadError.value);
    }
  }
});
onBeforeUnmount(() => {
  disposed = true;
  latestLoadRequest += 1;
  if (timer) clearInterval(timer);
});
</script>

<template>
  <Page
    title="索引与任务"
    description="观察解析、切分、向量化和索引重建状态，及时处理异常任务。"
  >
    <KnowledgeSpaceHeader :loading="loading" @refresh="load" />
    <NAlert v-if="loadError" type="warning" :bordered="false" class="mb-4">
      {{ loadError }}
    </NAlert>
    <div class="grid gap-3 md:grid-cols-3">
      <NCard size="small">
        <div class="text-sm text-muted-foreground">任务总数</div>
        <div class="mt-2 text-2xl font-semibold">{{ total }}</div>
      </NCard>
      <NCard size="small">
        <div class="text-sm text-muted-foreground">处理中</div>
        <div class="mt-2 text-2xl font-semibold">{{ running }}</div>
      </NCard>
      <NCard size="small">
        <div class="text-sm text-muted-foreground">异常任务</div>
        <div class="mt-2 text-2xl font-semibold text-error">
          {{ failed }}
        </div>
      </NCard>
    </div>
    <NCard class="mt-4" title="任务队列" :bordered="false">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div class="flex gap-2">
          <NSelect
            v-model:value="status"
            clearable
            class="w-36"
            placeholder="全部状态"
            :options="jobStatusOptions"
            @update:value="
              () => {
                pagination.page = 1;
                load();
              }
            "
          />
          <NButton @click="load()">刷新</NButton>
          <div class="flex items-center gap-2 text-sm">
            <NSwitch v-model:value="autoRefresh" />每 5 秒自动刷新
          </div>
        </div>
        <NButton
          v-access:code="['knowledge:index:rebuild']"
          type="primary"
          :loading="rebuilding"
          :disabled="!activeSpaceId"
          @click="rebuild"
        >
          重建当前空间索引
        </NButton>
      </div>
      <NAlert v-if="failed" type="warning" :bordered="false" class="mb-4">
        当前有
        {{ failed }}
        个异常任务。建议先查看错误详情并重试，再决定是否重建索引。
      </NAlert>
      <NDataTable
        v-if="jobs.length || loading"
        remote
        :bordered="false"
        :columns="columns"
        :data="jobs"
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
      <KnowledgeEmptyState v-else description="当前筛选条件下暂无任务" />
    </NCard>

    <NDrawer v-model:show="drawer" :width="560">
      <NDrawerContent
        :title="detail ? `任务 #${detail.id}` : '任务详情'"
        closable
      >
        <NDescriptions
          v-if="detail"
          bordered
          label-placement="left"
          :column="1"
        >
          <NDescriptionsItem label="状态">
            <KnowledgeStatusTag :value="detail.status" />
          </NDescriptionsItem>
          <NDescriptionsItem label="任务类型">
            {{ detail.jobType || '-' }}
          </NDescriptionsItem>
          <NDescriptionsItem label="处理阶段">
            {{ getStageLabel(detail.stage) }}
          </NDescriptionsItem>
          <NDescriptionsItem label="处理进度">
            {{ detail.progress ?? 0 }}%
          </NDescriptionsItem>
          <NDescriptionsItem label="尝试次数">
            {{ detail.attempts ?? 0 }}/{{ detail.maxAttempts ?? 0 }}
          </NDescriptionsItem>
          <NDescriptionsItem label="文档 ID">
            {{ detail.documentId || '-' }}
          </NDescriptionsItem>
          <NDescriptionsItem label="创建时间">
            {{ formatBackendDateTime(detail.createTime) }}
          </NDescriptionsItem>
          <NDescriptionsItem label="开始时间">
            {{
              detail.startedTime
                ? formatBackendDateTime(detail.startedTime)
                : '-'
            }}
          </NDescriptionsItem>
          <NDescriptionsItem label="完成时间">
            {{
              detail.finishedTime
                ? formatBackendDateTime(detail.finishedTime)
                : '-'
            }}
          </NDescriptionsItem>
          <NDescriptionsItem label="错误信息">
            <span class="whitespace-pre-wrap text-error">{{
              detail.errorMessage || '-'
            }}</span>
          </NDescriptionsItem>
        </NDescriptions>
      </NDrawerContent>
    </NDrawer>
  </Page>
</template>
