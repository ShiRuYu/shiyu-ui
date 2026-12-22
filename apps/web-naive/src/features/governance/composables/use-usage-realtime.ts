import { onBeforeUnmount, onMounted } from 'vue';

import { useAccessStore } from '@vben/stores';

/**
 * 用量实时推送客户端：连接后端 /ws/usage，收到 USAGE_RECORD /
 * EMBEDDING_USAGE_RECORD / USAGE_DAILY_AGGREGATE 后防抖触发 onUsage，
 * 页面据此重新拉取聚合数据。此前前端从未连接该 WebSocket，
 * 用量页只能挂载/手动刷新，跨标签产生用量不会实时更新。
 *
 * 握手需登录态：Sa-Token 全局过滤器拦截 /**，浏览器 WebSocket 不能
 * 设置 Authorization 头，故以同名查询参数携带 token（后端从参数读取）。
 */
export function buildUsageWsUrl(
  location: Pick<Location, 'host' | 'protocol'>,
  token: null | string,
): string {
  const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const base = `${scheme}//${location.host}/ws/usage`;
  return token
    ? `${base}?Authorization=${encodeURIComponent(`Bearer ${token}`)}`
    : base;
}

const USAGE_EVENT_TYPES = new Set([
  'EMBEDDING_USAGE_RECORD',
  'USAGE_DAILY_AGGREGATE',
  'USAGE_RECORD',
]);

export function isUsageEvent(data: unknown): boolean {
  if (typeof data !== 'string') return false;
  try {
    const parsed = JSON.parse(data) as { type?: unknown };
    return typeof parsed.type === 'string' && USAGE_EVENT_TYPES.has(parsed.type);
  } catch {
    return false;
  }
}

export function useUsageRealtime(onUsage: () => void) {
  let socket: null | WebSocket = null;
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  function scheduleRefresh() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      if (!disposed) onUsage();
    }, 500);
  }

  function connect() {
    if (disposed || typeof WebSocket === 'undefined') return;
    let token: null | string = null;
    try {
      token = useAccessStore().accessToken;
    } catch {
      // 无 Pinia 上下文（如单测）时无 token 连接，后端会拒绝握手并走重连。
    }
    socket = new WebSocket(buildUsageWsUrl(window.location, token));
    socket.addEventListener('message', (event) => {
      if (isUsageEvent(event.data)) scheduleRefresh();
    });
    socket.addEventListener('close', () => {
      socket = null;
      if (!disposed) {
        reconnectTimer = setTimeout(connect, 5000);
      }
    });
    socket.addEventListener('error', () => socket?.close());
  }

  onMounted(connect);
  onBeforeUnmount(() => {
    disposed = true;
    clearTimeout(debounceTimer);
    clearTimeout(reconnectTimer);
    socket?.close();
    socket = null;
  });
}
