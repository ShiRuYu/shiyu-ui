import { requestClient } from '#/shared/api/request';

export interface UsageOverview {
  total_calls: number;
  total_tokens: number;
  total_cost: null | number;
  unknown_cost_calls: number;
  avg_latency_ms: number;
  platform_count: number;
  model_count: number;
}

/**
 * /daily 行：全类型按 usage_type 分组，不含 token / 成本。
 * 后端真实形状见 UsageRecordRepositoryImpl.aggregateRecords。
 */
export interface DailyUsage {
  usage_date: string;
  usage_type: string;
  call_count: number;
  avg_latency_ms: null | number;
}

/** /weekly 行：与 /daily 同形，日期键为 usage_week。 */
export interface WeeklyUsage {
  usage_week: string;
  usage_type: string;
  call_count: number;
  avg_latency_ms: null | number;
}

/** /monthly 行：与 /daily 同形，日期键为 usage_month。 */
export interface MonthlyUsage {
  usage_month: string;
  usage_type: string;
  call_count: number;
  avg_latency_ms: null | number;
}

export interface ModelUsage {
  platform: string;
  model: string;
  call_count: number;
  total_tokens: number;
  total_cost: null | number;
  unknown_cost_calls: number;
  avg_latency_ms: number;
}

export function formatUsageCost(
  cost: null | number | undefined,
  unknownCalls = 0,
) {
  if (cost === null || cost === undefined) {
    return unknownCalls > 0 ? `未知（${unknownCalls} 次未计价）` : '未知';
  }
  return cost.toFixed(4);
}

/**
 * 获取用量概览
 */
export async function getUsageOverviewApi() {
  return requestClient.get<UsageOverview>('/api/governance/usage/overview');
}

/**
 * 按日查询聚合用量
 */
export async function getDailyUsageApi(days = 7) {
  return requestClient.get<DailyUsage[]>('/api/governance/usage/daily', {
    params: { days },
  });
}

/**
 * 按周查询聚合用量
 */
export async function getWeeklyUsageApi(weeks = 4) {
  return requestClient.get<WeeklyUsage[]>('/api/governance/usage/weekly', {
    params: { weeks },
  });
}

/**
 * 按月查询聚合用量
 */
export async function getMonthlyUsageApi(months = 6) {
  return requestClient.get<MonthlyUsage[]>('/api/governance/usage/monthly', {
    params: { months },
  });
}

/**
 * 按模型查询聚合用量
 */
export async function getModelUsageApi() {
  return requestClient.get<ModelUsage[]>('/api/governance/usage/by-model');
}
