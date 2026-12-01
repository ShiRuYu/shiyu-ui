<script lang="ts" setup>
import { nextTick, watch } from 'vue';

import { useVueFlow } from '@vue-flow/core';

/**
 * 图谱视图工具条。必须是 `<VueFlow>` 的子组件才能调 `useVueFlow`：
 * 之前它在画布组件顶层调用，`<VueFlow>` 只是模板里的子组件，
 * 缩放 / 适应按钮取不到提供者实例。
 */
const props = defineProps<{ fitSignal: string; isFullscreen: boolean }>();
const emit = defineEmits<{ toggleFullscreen: [] }>();

const { fitView, zoomIn, zoomOut } = useVueFlow();

// 节点集合变化时重新适应画布（父组件通过 fitSignal 通知，
// 选节点 / 拖拽不产生新的 signal，不重置视图）。
watch(
  () => props.fitSignal,
  async (value, oldValue) => {
    if (!value || value === oldValue) return;
    await nextTick();
    try {
      await fitView({ padding: 0.2 });
    } catch {
      // Vue Flow 尚未挂载时忽略。
    }
  },
);
</script>

<template>
  <div
    class="absolute right-4 top-4 z-10 flex items-center gap-1 rounded-lg border bg-white/95 p-1 shadow-sm dark:bg-slate-900/95"
    role="toolbar"
    aria-label="图谱视图工具"
  >
    <button
      class="graph-tool-button"
      type="button"
      title="放大"
      aria-label="放大"
      data-testid="knowledge-graph-zoom-in"
      @click="() => zoomIn()"
    >
      +
    </button>
    <button
      class="graph-tool-button"
      type="button"
      title="缩小"
      aria-label="缩小"
      data-testid="knowledge-graph-zoom-out"
      @click="() => zoomOut()"
    >
      −
    </button>
    <button
      class="graph-tool-button graph-tool-button-wide"
      type="button"
      title="适应画布"
      aria-label="适应画布"
      data-testid="knowledge-graph-fit-view"
      @click="fitView({ padding: 0.2 })"
    >
      适应
    </button>
    <button
      class="graph-tool-button graph-tool-button-wide"
      type="button"
      :title="isFullscreen ? '退出全屏' : '全屏'"
      :aria-label="isFullscreen ? '退出全屏' : '全屏'"
      data-testid="knowledge-graph-fullscreen"
      @click="emit('toggleFullscreen')"
    >
      {{ isFullscreen ? '退出' : '全屏' }}
    </button>
  </div>
</template>

<style scoped>
.graph-tool-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 30px;
  height: 30px;
  font-size: 14px;
  font-weight: 600;
  color: #334155;
  border-radius: 6px;
}

.graph-tool-button:hover {
  color: #0f172a;
  background: #e2e8f0;
}

.graph-tool-button-wide {
  padding: 0 8px;
  font-size: 12px;
}
</style>
