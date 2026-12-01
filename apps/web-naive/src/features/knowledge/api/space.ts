import type { KnowledgeSpace, PageData } from './enterprise';

import { requestClient } from '#/shared/api/request';

export interface SpacePayload {
  accessMode?: string;
  bindingMode?: string;
  chunkOverlap?: number;
  chunkSize?: number;
  chunkStrategy?: string;
  code: string;
  description?: string;
  domainCode?: string;
  difficultyScaleId?: number;
  embeddingProfile?: string;
  name: string;
  rerankProfile?: string;
  reviewMode?: string;
}

/**
 * 更新空间的白名单字段，与后端 `UpdateSpaceRequest` 一致：
 * 没有 `code`（编码创建后不可改，后端也不接收），有 `status`。
 */
export interface UpdateSpacePayload {
  accessMode?: string;
  bindingMode?: string;
  chunkOverlap?: number;
  chunkSize?: number;
  chunkStrategy?: string;
  description?: string;
  difficultyScaleId?: number;
  domainCode?: string;
  embeddingProfile?: string;
  name?: string;
  rerankProfile?: string;
  reviewMode?: string;
  status?: number;
}

export interface SpaceMember {
  principalType: 'ROLE' | 'USER';
  /** 表单态可为空（未填）；提交前必须校验必填，后端 `principalId` 为 `@NotNull`。 */
  principalId?: number;
  spaceRole: 'ADMIN' | 'EDITOR' | 'REVIEWER' | 'VIEWER';
}

export function getKnowledgeSpaceOptions() {
  return requestClient.get<KnowledgeSpace[]>('/api/knowledge/spaces/options');
}
export function getSpaceMembers(id: number) {
  return requestClient.get<SpaceMember[]>(
    `/api/knowledge/spaces/${id}/members`,
  );
}
export function updateSpace(id: number, data: UpdateSpacePayload) {
  return requestClient.put<KnowledgeSpace>(`/api/knowledge/spaces/${id}`, data);
}
export function deleteSpace(id: number) {
  return requestClient.delete(`/api/knowledge/spaces/${id}`);
}
export function replaceSpaceMembers(id: number, data: SpaceMember[]) {
  return requestClient.put(`/api/knowledge/spaces/${id}/members`, data);
}
export type { KnowledgeSpace, PageData };
