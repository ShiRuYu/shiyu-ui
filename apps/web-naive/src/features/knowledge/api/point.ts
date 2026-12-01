import type { KnowledgeDomainCode } from './enterprise';

import { requestClient } from '#/shared/api/request';

import { getSpaces } from './enterprise';

export interface KnowledgePoint {
  category?: string;
  code: string;
  description?: string;
  difficultyLevel?: number;
  id: number;
  name: string;
  spaceId: number;
  tags?: string;
}

export interface KnowledgePointPage {
  items: KnowledgePoint[];
  total: number;
}

export interface KnowledgePointPayload {
  category?: string;
  code: string;
  description?: string;
  difficultyLevel?: number;
  name: string;
  tags?: string;
}

/**
 * 后端图谱节点（`KnowledgeResponse`）：字段是 `difficulty`（不是
 * `difficultyLevel`），且没有 `spaceId`。不要把它直接当 `KnowledgePoint` 用。
 */
export interface KnowledgeGraphNode {
  category?: string;
  childIds?: number[];
  code: string;
  description?: string;
  difficulty?: number | null;
  id: number;
  name: string;
  parentIds?: number[];
  tags?: string;
}

export interface KnowledgeGraphResponse {
  childNodes?: KnowledgeGraphNode[];
  node?: KnowledgeGraphNode | null;
  parentNodes?: KnowledgeGraphNode[];
  relatedNodes?: KnowledgeGraphNode[];
}

/** 图谱节点 → `KnowledgePoint`：`difficulty` 映射为 `difficultyLevel`，保留全部节点字段。 */
export function toKnowledgePoint(
  node: KnowledgeGraphNode,
  spaceId: number,
): KnowledgePoint {
  return {
    category: node.category,
    code: node.code,
    description: node.description,
    difficultyLevel: node.difficulty ?? undefined,
    id: node.id,
    name: node.name,
    spaceId,
    tags: node.tags,
  };
}

export function getKnowledgePoint(pointId: number) {
  return requestClient.get<KnowledgePoint>(`/api/knowledge/points/${pointId}`);
}

export function getKnowledgePointGraph(pointId: number) {
  return requestClient.get<KnowledgeGraphResponse>(
    `/api/knowledge/points/${pointId}/graph`,
  );
}

export function findKnowledgePointPath(fromId: number, toId: number) {
  return requestClient.get<number[]>('/api/knowledge/points/path', {
    params: { fromId, toId },
  });
}

export function getKnowledgePointPrerequisites(
  pointId: number,
  masteredIds: number[] = [],
) {
  return requestClient.get<number[]>(
    `/api/knowledge/points/${pointId}/prerequisites`,
    {
      params: {
        masteredIds: masteredIds.length > 0 ? masteredIds : undefined,
      },
    },
  );
}

export function getKnowledgePoints(
  spaceId: number,
  params: {
    category?: string;
    keyword?: string;
    pageNum: number;
    pageSize: number;
  },
) {
  return requestClient.get<KnowledgePointPage>(
    `/api/knowledge/spaces/${spaceId}/points`,
    { params },
  );
}

export function createKnowledgePoint(
  spaceId: number,
  data: KnowledgePointPayload,
) {
  return requestClient.post<KnowledgePoint>(
    `/api/knowledge/spaces/${spaceId}/points`,
    data,
  );
}

export function updateKnowledgePoint(
  id: number,
  data: {
    category?: string;
    description?: string;
    difficultyLevel?: number;
    name?: string;
    tags?: string;
  },
) {
  return requestClient.put<KnowledgePoint>(`/api/knowledge/points/${id}`, data);
}

export function deleteKnowledgePoint(id: number) {
  return requestClient.delete(`/api/knowledge/points/${id}`);
}

/**
 * 知识点下拉选项。独立请求空间列表，不复用共享知识 store：
 * 之前这里调 `store.loadSpaces(false, domainCode)` 会把共享 `spaces`
 * 替换为仅该域的列表，并可能重置 `activeSpaceId`，悄悄切走当前空间。
 * 优先取编码为 `default` 的空间，否则取列表第一项。
 */
export async function getKnowledgePointOptions(
  domainCode: KnowledgeDomainCode = 'EDUCATION',
) {
  const spaces = await getSpaces({ domainCode, pageNum: 1, pageSize: 100 });
  const space =
    spaces.items.find((item) => item.code === 'default') ?? spaces.items[0];
  if (!space) return [];
  const result = await getKnowledgePoints(space.id, {
    pageNum: 1,
    pageSize: 1000,
  });
  return result.items.map((point) => ({
    id: point.id,
    name: `[${point.code}] ${point.name}`,
  }));
}
