<script setup lang="ts">
import type { PluginInfo, PluginMarketEntry } from '#/features/tooling/api';

import { onMounted, onUnmounted, ref } from 'vue';

import {
  NAlert,
  NButton,
  NEmpty,
  NList,
  NListItem,
  NPopconfirm,
  NSpace,
  NTag,
} from 'naive-ui';

import { message } from '#/adapter/naive';
import {
  installPluginFromMarket,
  listPluginMarket,
  listPlugins,
  rescanPlugins,
  startPlugin,
  stopPlugin,
  uninstallPlugin,
} from '#/features/tooling/api';
import { PlatformWorkspaceShell } from '#/shared';

const plugins = ref<PluginInfo[]>([]);
const market = ref<PluginMarketEntry[]>([]);
const error = ref(false);
const busyId = ref<null | string>(null);
let disposed = false;
let latestRequestId = 0;

/** 后端 state → 展示文案与颜色。 */
type PluginStateTagType = 'default' | 'error' | 'info' | 'success' | 'warning';

function stateMeta(state?: string): {
  label: string;
  type: PluginStateTagType;
} {
  switch (state) {
    case 'ACTIVE':
      return { label: '运行中', type: 'success' };
    case 'STARTING':
      return { label: '启动中', type: 'info' };
    case 'STOPPING':
      return { label: '停止中', type: 'warning' };
    case 'INSTALLED':
      return { label: '已安装', type: 'default' };
    case 'RESOLVED':
      return { label: '已解析', type: 'default' };
    case 'STOPPED':
      return { label: '已停止', type: 'default' };
    case 'FAILED':
      return { label: '启动失败', type: 'error' };
    default:
      return { label: state || '未知状态', type: 'default' };
  }
}

function formatLoadedAt(value?: string) {
  if (!value) return '';
  if (/^\d+$/.test(value)) {
    const date = new Date(Number(value));
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
  }
  return value;
}

function isRunning(plugin: PluginInfo) {
  return plugin.state === 'ACTIVE' || plugin.state === 'STARTING';
}

async function loadPlugins() {
  const requestId = ++latestRequestId;
  error.value = false;
  try {
    const result = (await listPlugins()) ?? [];
    if (disposed || requestId !== latestRequestId) return;
    plugins.value = result;
    market.value = (await listPluginMarket().catch(() => [])) ?? [];
  } catch {
    if (disposed || requestId !== latestRequestId) return;
    error.value = true;
  }
}

async function runLifecycle(
  plugin: PluginInfo,
  action: 'start' | 'stop' | 'uninstall',
) {
  if (busyId.value) return;
  busyId.value = plugin.id;
  const labels = { start: '启动', stop: '停止', uninstall: '卸载' } as const;
  try {
    if (action === 'start') await startPlugin(plugin.id);
    else if (action === 'stop') await stopPlugin(plugin.id);
    else await uninstallPlugin(plugin.id);
    message.success(`${labels[action]}插件成功`);
    await loadPlugins();
  } catch {
    message.error(`${labels[action]}插件失败，请稍后重试`);
  } finally {
    busyId.value = null;
  }
}

function marketName(e: PluginMarketEntry) { try { return JSON.parse(e.manifest || '{}').name || e.id; } catch { return e.id; } }
async function onInstall(entry: PluginMarketEntry) {
  busyId.value = entry.id;
  try { await installPluginFromMarket(entry.id); message.success('安装插件成功'); await loadPlugins(); }
  catch { message.error('安装插件失败，请稍后重试'); } finally { busyId.value = null; }
}
async function onRescan() {
  if (busyId.value) return;
  busyId.value = '__scan__';
  try {
    await rescanPlugins();
    message.success('已重新扫描插件目录');
    await loadPlugins();
  } catch {
    message.error('重新扫描插件目录失败，请稍后重试');
  } finally {
    busyId.value = null;
  }
}

onMounted(() => void loadPlugins());
onUnmounted(() => {
  disposed = true;
  latestRequestId += 1;
});
</script>
<template>
  <PlatformWorkspaceShell
    eyebrow="Platform Governance"
    title="插件市场"
    description="查看已安装插件的运行状态，启停或卸载；新插件来自插件市场，需经来源与签名校验后才能启用。"
  >
    <NAlert v-if="error" type="warning" :bordered="false">
      暂未发现可安装插件，请先配置受信任发布者或开发模式插件。
    </NAlert>
    <template v-else-if="!plugins.length">
      <NList v-if="market.length" bordered>
        <NListItem v-for="entry in market.filter((e) => e.enabled)" :key="entry.id">
          <NSpace justify="space-between" align="center" style="width: 100%">
            <span><strong>{{ marketName(entry) }}</strong><small>{{ entry.version }}</small></span>
            <NButton size="small" type="primary" :loading="busyId === entry.id" @click="onInstall(entry)">安装</NButton>
          </NSpace>
        </NListItem>
      </NList>
      <NEmpty v-else description="暂无可安装插件" />
    </template>
    <template v-else>
      <NSpace class="toolbar">
        <NButton
          :loading="busyId === '__scan__'"
          :disabled="!!busyId"
          @click="onRescan"
          v-access:code="['plugin:scan']"
        >
          重新扫描
        </NButton>
      </NSpace>
      <NList bordered>
        <NListItem v-for="plugin in plugins" :key="plugin.id">
          <NSpace justify="space-between" align="center" style="width: 100%">
            <span>
              <strong>{{ plugin.name }}</strong>
              <small>{{ plugin.version || '未标记版本' }}</small>
              <small v-if="plugin.description">{{ plugin.description }}</small>
              <small v-if="formatLoadedAt(plugin.loadedAt)">
                加载于 {{ formatLoadedAt(plugin.loadedAt) }}
              </small>
            </span>
            <NSpace align="center">
              <NTag :type="stateMeta(plugin.state).type">
                {{ stateMeta(plugin.state).label }}
              </NTag>
              <NButton
                v-if="!isRunning(plugin)"
                size="small"
                type="primary"
                :loading="busyId === plugin.id"
                :disabled="!!busyId"
                @click="runLifecycle(plugin, 'start')"
                v-access:code="['plugin:start']"
              >
                启动
              </NButton>
              <NButton
                v-if="isRunning(plugin)"
                size="small"
                :loading="busyId === plugin.id"
                :disabled="!!busyId"
                @click="runLifecycle(plugin, 'stop')"
                v-access:code="['plugin:stop']"
              >
                停止
              </NButton>
              <NPopconfirm @positive-click="runLifecycle(plugin, 'uninstall')">
                <template #trigger>
                  <NButton
                    size="small"
                    type="error"
                    :loading="busyId === plugin.id"
                    :disabled="!!busyId"
                    v-access:code="['plugin:uninstall']"
                  >
                    卸载
                  </NButton>
                </template>
                确定卸载插件 {{ plugin.name }} 吗？
              </NPopconfirm>
            </NSpace>
          </NSpace>
        </NListItem>
      </NList>
    </template>
  </PlatformWorkspaceShell>
</template>
<style scoped>
small {
  display: block;
  margin-top: 4px;
  color: #64748b;
}

.toolbar {
  margin-bottom: 12px;
}
</style>
