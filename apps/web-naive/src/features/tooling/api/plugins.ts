import { requestClient } from '#/shared/api/request';

/**
 * 后端 PluginInfoVO 的真实形状：状态字段叫 state，没有 signed。
 * PluginState: INSTALLED / RESOLVED / STARTING / ACTIVE / STOPPING /
 * STOPPED / FAILED。
 */
export interface PluginInfo {
  id: string;
  name: string;
  version?: string;
  description?: string;
  state?: string;
  loadedAt?: string;
}

/** 兼容旧名。 */
export type PluginSummary = PluginInfo;

export function listPlugins() {
  return requestClient.get<PluginInfo[]>('/api/tooling/plugins');
}

/** 启动插件：POST /api/tooling/plugins/start?pluginId= */
export function startPlugin(pluginId: string) {
  return requestClient.post('/api/tooling/plugins/start', null, {
    params: { pluginId },
  });
}

/** 停止插件：POST /api/tooling/plugins/stop?pluginId= */
export function stopPlugin(pluginId: string) {
  return requestClient.post('/api/tooling/plugins/stop', null, {
    params: { pluginId },
  });
}

/** 卸载插件：POST /api/tooling/plugins/uninstall?pluginId= */
export function uninstallPlugin(pluginId: string) {
  return requestClient.post('/api/tooling/plugins/uninstall', null, {
    params: { pluginId },
  });
}

/** 重新扫描插件目录：POST /api/tooling/plugins/scan */
export function rescanPlugins() {
  return requestClient.post('/api/tooling/plugins/scan');
}

export interface PluginMarketEntry { id: string; version?: string; source?: string; manifest?: string; enabled?: boolean }
export function listPluginMarket() { return requestClient.get<PluginMarketEntry[]>('/api/tooling/plugins/market'); }
export function installPluginFromMarket(pluginId: string) { return requestClient.post(`/api/tooling/plugins/market/${pluginId}/install`); }
