<script lang="ts" setup>
import type { Edge, Node } from '@vue-flow/core';

import {
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
} from 'vue';

import { Background } from '@vue-flow/background';
import { MarkerType, VueFlow } from '@vue-flow/core';
import { MiniMap } from '@vue-flow/minimap';

import '@vue-flow/core/dist/style.css';
import '@vue-flow/core/dist/theme-default.css';

import KnowledgeGraphToolbar from './knowledge-graph-toolbar.vue';

export interface KnowledgeGraphNode {
  code: string;
  group?: 'center' | 'child' | 'parent' | 'related';
  id: number;
  name: string;
}

export interface KnowledgeGraphEdge {
  direction?: 'child' | 'parent' | 'related';
  id: string;
  relationType?: string;
  source: number;
  target: number;
  weight?: number;
}

const props = defineProps<{
  edges: KnowledgeGraphEdge[];
  nodes: KnowledgeGraphNode[];
  selectedId?: number;
}>();

const emit = defineEmits<{
  (e: 'selectEdge', edge: KnowledgeGraphEdge): void;
  (e: 'selectNode', nodeId: number): void;
}>();

const flowNodes = shallowRef<Node[]>([]);
const flowEdges = shallowRef<Edge[]>([]);
const canvasRoot = ref<HTMLElement>();
const isFullscreen = ref(false);
// 已落位的节点坐标按节点 id 保留，只给新节点算位置；
// 切换中心节点后旧节点复用旧坐标，不再整树重排。
const nodePositions = new Map<string, { x: number; y: number }>();
// 上一次做过 fitView 的节点集合；只有节点集合变化时才重新适应画布，
// 选节点 / 拖拽后不再重置缩放和平移。
let lastFittedNodeKey = '';
const fitSignal = ref('');
const relationLabels: Record<string, string> = {
  BELONG: '归属',
  INCLUDE: '包含',
  NEXT: '后续',
  PRE: '前置',
  RELATED: '相关',
  SIMILAR: '相似',
};

function getEdgeColor(direction?: KnowledgeGraphEdge['direction']) {
  if (direction === 'parent') return '#16a34a';
  if (direction === 'child') return '#d97706';
  return '#2563eb';
}

function getEdgeLabel(edge: KnowledgeGraphEdge) {
  const configuredLabel =
    relationLabels[edge.relationType?.toUpperCase() || ''];
  if (configuredLabel) return configuredLabel;
  if (edge.direction === 'parent') return '前置';
  if (edge.direction === 'child') return '后续';
  if (edge.direction === 'related') return '相关';
  return edge.relationType || '关系';
}

async function syncGraph() {
  const nodeKey = props.nodes
    .map((node) => node.id)
    .toSorted((a, b) => a - b)
    .join(',');
  flowNodes.value = props.nodes.map((node, index) => {
    const id = String(node.id);
    let position = nodePositions.get(id);
    if (!position) {
      position = positionFor(node, index);
      nodePositions.set(id, position);
    }
    return {
      id,
      type: 'default',
      label: node.name || node.code,
      position: { ...position },
      class:
        node.id === props.selectedId
          ? 'knowledge-graph-node knowledge-graph-node-selected'
          : 'knowledge-graph-node',
      data: node,
    };
  });
  // 清掉已不在图中的节点坐标，避免旧坐标无限累积。
  for (const id of [...nodePositions.keys()]) {
    if (!props.nodes.some((node) => String(node.id) === id)) {
      nodePositions.delete(id);
    }
  }
  flowEdges.value = props.edges.map((edge) => ({
    id: edge.id,
    source: String(edge.source),
    target: String(edge.target),
    label: edge.relationType || '关系',
    markerEnd: MarkerType.ArrowClosed,
    data: edge,
  }));
  flowEdges.value = flowEdges.value.map((flowEdge) => {
    const edge = flowEdge.data as KnowledgeGraphEdge;
    const color = getEdgeColor(edge.direction);
    const label = getEdgeLabel(edge);
    return {
      ...flowEdge,
      type: edge.direction === 'related' ? 'default' : 'smoothstep',
      label,
      labelShowBg: true,
      labelBgPadding: [6, 3] as [number, number],
      labelBgBorderRadius: 4,
      labelBgStyle: {
        fill: '#ffffff',
        fillOpacity: 0.96,
        stroke: color,
        strokeWidth: 1,
      },
      labelStyle: {
        fill: color,
        fontSize: '12px',
        fontWeight: '600',
      },
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color,
        width: 18,
        height: 18,
      },
      style: {
        stroke: color,
        strokeDasharray: edge.direction === 'related' ? '7 5' : undefined,
        strokeWidth: 2.5,
      },
      zIndex: edge.direction === 'related' ? 1 : 2,
    };
  });
  await nextTick();
  // 只有节点集合变化时才重新适应画布；选节点 / 拖拽后不重置视图。
  if (nodeKey !== lastFittedNodeKey) {
    lastFittedNodeKey = nodeKey;
    fitSignal.value = nodeKey;
  }
}

function positionFor(node: KnowledgeGraphNode, index: number) {
  const groupedIndex = props.nodes
    .slice(0, index)
    .filter((item) => item.group === node.group).length;
  const groupSize = props.nodes.filter(
    (item) => item.group === node.group,
  ).length;
  if (node.group === 'center') return { x: 350, y: 240 };
  if (node.group === 'parent') return { x: 70, y: 80 + groupedIndex * 150 };
  if (node.group === 'child') return { x: 650, y: 80 + groupedIndex * 150 };
  if (node.group === 'related') {
    const width = Math.max(1, Math.min(groupSize, 4));
    return {
      x: 250 + (groupedIndex % width) * 210,
      y: 470 + Math.floor(groupedIndex / width) * 140,
    };
  }
  return { x: 350 + (index % 3) * 220, y: 80 + Math.floor(index / 3) * 150 };
}

watch(() => [props.nodes, props.edges, props.selectedId], syncGraph, {
  deep: true,
  immediate: true,
});

function handleNodeClick({ node }: { node: Node }) {
  const id = Number(node.id);
  if (id) emit('selectNode', id);
}

/** 用户拖拽后把新坐标写回保留表，下次同步不再弹回旧位置。 */
function handleNodesChange(
  changes: Array<{
    id?: string;
    position?: { x: number; y: number };
    type?: string;
  }>,
) {
  for (const change of changes) {
    if (
      change.type === 'position' &&
      change.id &&
      change.position &&
      Number.isFinite(change.position.x) &&
      Number.isFinite(change.position.y)
    ) {
      nodePositions.set(change.id, { ...change.position });
    }
  }
}

function handleEdgeClick({ edge }: { edge: Edge }) {
  const data = edge.data as KnowledgeGraphEdge | undefined;
  const value = data || props.edges.find((item) => item.id === edge.id);
  if (value) emit('selectEdge', value);
}

async function toggleFullscreen() {
  if (!canvasRoot.value) return;
  if (document.fullscreenElement) {
    await document.exitFullscreen();
    return;
  }
  await canvasRoot.value.requestFullscreen();
}

function handleFullscreenChange() {
  isFullscreen.value = document.fullscreenElement === canvasRoot.value;
}

onMounted(() => {
  document.addEventListener('fullscreenchange', handleFullscreenChange);
});

onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', handleFullscreenChange);
});
</script>

<template>
  <div
    ref="canvasRoot"
    class="knowledge-graph-canvas relative h-full min-h-[560px] w-full"
    :class="{ 'knowledge-graph-canvas-fullscreen': isFullscreen }"
  >
    <VueFlow
      :edges="flowEdges"
      :nodes="flowNodes"
      :elements-selectable="true"
      :nodes-connectable="false"
      :nodes-draggable="true"
      fit-view-on-init
      @edge-click="handleEdgeClick"
      @node-click="handleNodeClick"
      @nodes-change="handleNodesChange"
    >
      <KnowledgeGraphToolbar
        :fit-signal="fitSignal"
        :is-fullscreen="isFullscreen"
        @toggle-fullscreen="toggleFullscreen"
      />
      <Background pattern-color="#cbd5e1" :gap="20" />
      <MiniMap pannable zoomable />
    </VueFlow>
  </div>
</template>

<style scoped>
.knowledge-graph-canvas :deep(.vue-flow__node) {
  min-width: 150px;
  color: #0f172a;
  background: #fff;
  border: 1px solid #94a3b8;
  border-radius: 10px;
  box-shadow: 0 2px 8px rgb(15 23 42 / 8%);
}

.knowledge-graph-canvas :deep(.knowledge-graph-node-selected) {
  border-color: #2563eb;
  box-shadow: 0 0 0 3px rgb(37 99 235 / 18%);
}

.knowledge-graph-canvas :deep(.vue-flow__edge-text) {
  font-size: 11px;
  fill: #475569;
}

.knowledge-graph-canvas-fullscreen {
  position: fixed;
  inset: 0;
  z-index: 1000;
  min-height: 100vh;
  background: #fff;
}

.knowledge-graph-canvas:fullscreen {
  min-height: 100vh;
  background: #fff;
}
</style>
