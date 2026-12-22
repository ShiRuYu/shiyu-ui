<script setup lang="ts">
import type {
  DailyUsage,
  MonthlyUsage,
  UsageOverview,
  WeeklyUsage,
} from '#/features/governance';

import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import {
  NAlert,
  NButton,
  NCard,
  NEmpty,
  NList,
  NListItem,
  NSpace,
  NSpin,
  NStatistic,
} from 'naive-ui';

import {
  formatUsageCost,
  getDailyUsageApi,
  getMonthlyUsageApi,
  getUsageOverviewApi,
  getWeeklyUsageApi,
} from '#/features/governance';
import { PlatformWorkspaceShell } from '#/shared';

import { useUsageRealtime } from '../composables/use-usage-realtime';

const router = useRouter();
const loading = ref(false);
const error = ref(false);
const overview = ref<UsageOverview>();

type UsagePeriod = 'daily' | 'monthly' | 'weekly';

/** 归一化后的列表行：三种周期只差在 period 键名。 */
interface PeriodUsageRow {
  period: string;
  usage_type: string;
  call_count: number;
  avg_latency_ms: null | number;
}

const period = ref<UsagePeriod>('daily');
const periodUsage = ref<PeriodUsageRow[]>([]);
let requestId = 0;
let disposed = false;

const periodLabel = computed(() =>
  period.value === 'daily'
    ? '近 30 日用量'
    : period.value === 'weekly'
      ? '近 4 周用量'
      : '近 6 个月用量',
);

async function loadPeriodUsage(
  current: UsagePeriod,
): Promise<PeriodUsageRow[]> {
  if (current === 'weekly') {
    const rows: WeeklyUsage[] = (await getWeeklyUsageApi(4)) ?? [];
    return rows.map((row) => ({
      avg_latency_ms: row.avg_latency_ms,
      call_count: row.call_count,
      period: row.usage_week,
      usage_type: row.usage_type,
    }));
  }
  if (current === 'monthly') {
    const rows: MonthlyUsage[] = (await getMonthlyUsageApi(6)) ?? [];
    return rows.map((row) => ({
      avg_latency_ms: row.avg_latency_ms,
      call_count: row.call_count,
      period: row.usage_month,
      usage_type: row.usage_type,
    }));
  }
  const rows: DailyUsage[] = (await getDailyUsageApi(30)) ?? [];
  return rows.map((row) => ({
    avg_latency_ms: row.avg_latency_ms,
    call_count: row.call_count,
    period: row.usage_date,
    usage_type: row.usage_type,
  }));
}

const totalCost = computed(() =>
  formatUsageCost(
    overview.value?.total_cost,
    overview.value?.unknown_cost_calls,
  ),
);
const averageLatency = computed(() => {
  const value = overview.value?.avg_latency_ms;
  return value === null || value === undefined
    ? '—'
    : `${Math.round(value)} ms`;
});

async function loadUsage() {
  const currentRequestId = ++requestId;
  loading.value = true;
  error.value = false;
  try {
    const [summary, usage] = await Promise.all([
      getUsageOverviewApi(),
      loadPeriodUsage(period.value),
    ]);
    if (disposed || currentRequestId !== requestId) return;
    overview.value = summary;
    periodUsage.value = usage;
  } catch {
    if (disposed || currentRequestId !== requestId) return;
    error.value = true;
  } finally {
    if (!disposed && currentRequestId === requestId) {
      loading.value = false;
    }
  }
}

function setPeriod(next: UsagePeriod) {
  if (period.value === next) return;
  period.value = next;
  void loadUsage();
}

onMounted(() => void loadUsage());
// 其他标签/会话产生用量时经 /ws/usage 推送，实时刷新聚合。
useUsageRealtime(() => void loadUsage());
onBeforeUnmount(() => {
  disposed = true;
  requestId += 1;
});
</script>

<template>
  <PlatformWorkspaceShell
    eyebrow="Governance / Quota & Audit"
    title="配额与审计"
    description="窗口为近 30 天：调用次数与平均延迟覆盖全部类型，Token 与成本仅统计 LLM 调用；模型数 / Provider 数为当前启用数，与窗口无关。完整运行审计请进入运行观测。"
    :metrics="[
      { label: '调用次数', value: String(overview?.total_calls ?? 0) },
      { label: 'Token 用量', value: String(overview?.total_tokens ?? 0) },
      { label: '累计成本', value: totalCost },
      { label: '平均延迟', value: averageLatency },
    ]"
  >
    <NAlert v-if="error" type="warning" :bordered="false">
      配额与用量暂时不可用，请检查当前租户权限或稍后重试。
    </NAlert>
    <div v-else-if="loading" class="loading"><NSpin size="small" /></div>
    <template v-else>
      <NCard title="近 30 天租户用量" :bordered="false">
        <NSpace :size="32" wrap>
          <NStatistic label="模型数" :value="overview?.model_count ?? 0" />
          <NStatistic
            label="Provider 数"
            :value="overview?.platform_count ?? 0"
          />
          <NStatistic label="累计成本" :value="totalCost" />
          <NStatistic label="平均延迟" :value="averageLatency" />
        </NSpace>
        <p class="caliber-note">
          口径：调用次数与平均延迟覆盖全部类型；Token 与成本仅统计 LLM
          调用。模型数 / Provider 数为当前启用数，与窗口无关。
        </p>
      </NCard>

      <NCard :title="periodLabel" :bordered="false" class="mt-4">
        <template #header-extra>
          <NSpace :size="8">
            <NButton
              size="small"
              :type="period === 'daily' ? 'primary' : 'default'"
              @click="setPeriod('daily')"
            >
              按日
            </NButton>
            <NButton
              size="small"
              :type="period === 'weekly' ? 'primary' : 'default'"
              @click="setPeriod('weekly')"
            >
              按周
            </NButton>
            <NButton
              size="small"
              :type="period === 'monthly' ? 'primary' : 'default'"
              @click="setPeriod('monthly')"
            >
              按月
            </NButton>
          </NSpace>
        </template>
        <NEmpty v-if="!periodUsage.length" description="暂无用量记录" />
        <NList v-else bordered>
          <NListItem
            v-for="item in periodUsage"
            :key="`${item.period}-${item.usage_type}`"
          >
            <span class="usage-row">
              <strong>{{ item.period }}</strong>
              <small>
                {{ item.usage_type || '未分类' }} · {{ item.call_count }}
                次调用 · 平均延迟
                {{ Math.round(item.avg_latency_ms ?? 0) }} ms
              </small>
            </span>
          </NListItem>
        </NList>
      </NCard>
    </template>

    <template #side>
      <h3>审计入口</h3>
      <p>Run、Trace、工具审批和取消/失败记录统一在运行观测中查看。</p>
      <NSpace vertical>
        <NButton type="primary" @click="router.push('/observability/runs')">
          查看运行审计
        </NButton>
        <NButton @click="router.push('/observability/approvals')">
          查看工具审批
        </NButton>
        <NButton secondary @click="loadUsage">刷新用量</NButton>
      </NSpace>
    </template>
  </PlatformWorkspaceShell>
</template>

<style scoped>
.loading {
  display: grid;
  place-items: center;
  min-height: 180px;
}

.usage-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.usage-row small {
  color: #64748b;
}

.caliber-note {
  margin: 16px 0 0;
  font-size: 12px;
  color: #64748b;
}
</style>
