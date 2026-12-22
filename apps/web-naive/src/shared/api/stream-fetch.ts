import { useAccessStore } from '@vben/stores';

import { requestClient } from './request';

/**
 * 流式/下载/keepalive 场景的统一 fetch 入口：补 baseURL 与
 * Authorization，401 时与统一请求层一致地清 token 并登出
 * （best-effort，401 本身仍交回调用方处理）。
 * 调用方传站内 `/api/...` 路径与标准 RequestInit。
 */
async function apiFetch(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const token = useAccessStore().accessToken;
  const baseURL = requestClient.getBaseUrl() ?? '';
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }
  const response = await fetch(`${baseURL}${path}`, { ...init, headers });
  if (response.status === 401) {
    try {
      useAccessStore().setAccessToken(null);
      const { useAuthStore } = await import('#/store');
      await useAuthStore().logout(true, false);
    } catch {
      // Re-authentication is best-effort; caller still sees the 401.
    }
  }
  return response;
}

export { apiFetch };
