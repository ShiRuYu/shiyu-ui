/** education feature 共享模型：分页结果与接口错误信息提取。 */

/** 后端分页列表的统一返回形状（`{ items, total }`）。 */
export interface PageResult<T> {
  items: T[];
  total: number;
}

/**
 * 从请求失败中提取后端返回的错误信息：
 * 优先取响应体的 `message` / `error` 字段，其次取 Error 自身的 message，
 * 都没有时返回 fallback。
 */
export function getApiErrorMessage(error: unknown, fallback: string): string {
  const data = (error as { response?: { data?: unknown } } | null)?.response
    ?.data as { error?: unknown; message?: unknown } | null;
  const message = data?.message ?? data?.error;
  if (typeof message === 'string' && message.trim()) return message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
