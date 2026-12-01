import type { KnowledgeDocument } from './enterprise';

import { useAccessStore } from '@vben/stores';

import { requestClient } from '#/shared/api/request';

export interface KnowledgeDocumentSummary {
  docType: string;
  id: number;
  lifecycleStatus: string;
  parseStatus: string;
  spaceId: number;
  title: string;
}

/**
 * 与后端 `VersionView` 对齐：后端从不返回 `content` 字段（旧类型里的
 * `content?` 已删）；`modelProfile` / `publishedAt` 是后端有的前端缺失字段。
 */
export interface DocumentVersion {
  checksum?: string;
  documentId?: number;
  fileSize?: number;
  id: number;
  lifecycleStatus?: string;
  mimeType?: string;
  modelProfile?: string;
  objectKey?: string;
  parseStatus?: string;
  publishedAt?: string;
  spaceId?: number;
  title?: string;
  versionNo?: number;
}

export interface KnowledgeDocumentRelation {
  id: number;
  sourceDocumentId: number;
  targetDocumentId: number;
  relationType:
    | 'DERIVED_FROM'
    | 'DUPLICATE_OF'
    | 'REFERENCES'
    | 'RELATED_TO'
    | 'SUPERSEDES'
    | 'TRANSLATION_OF'
    | string;
  targetTitle?: string;
}

export function getKnowledgeDocumentRelations(documentId: number) {
  return requestClient.get<KnowledgeDocumentRelation[]>(
    `/api/knowledge/documents/${documentId}/relations`,
  );
}

export function replaceKnowledgeDocumentRelations(
  documentId: number,
  relations: Array<{ documentId: number; relationType: string }>,
) {
  return requestClient.put(`/api/knowledge/documents/${documentId}/relations`, {
    relations,
  });
}

export function getKnowledgeDocumentsByPoint(pointId: number) {
  return requestClient.get<KnowledgeDocumentSummary[]>(
    `/api/knowledge/points/${pointId}/documents`,
  );
}
export function getKnowledgePointIdsByDocument(documentId: number) {
  return requestClient.get<number[]>(
    `/api/knowledge/documents/${documentId}/points`,
  );
}
export function replaceKnowledgeDocumentPoints(
  documentId: number,
  pointIds: number[],
  relationType = 'RELATED',
) {
  return requestClient.put(`/api/knowledge/documents/${documentId}/points`, {
    pointIds,
    relationType,
  });
}
export function replaceKnowledgePointDocuments(
  pointId: number,
  documentIds: number[],
  relationType = 'RELATED',
) {
  return requestClient.put(`/api/knowledge/points/${pointId}/documents`, {
    documentIds,
    relationType,
  });
}
export function getDocumentVersions(id: number) {
  return requestClient.get<DocumentVersion[]>(
    `/api/knowledge/documents/${id}/versions`,
  );
}
/**
 * 文档预览。直接走 `fetch` + 手动取 token，不依赖全局响应拦截器：
 * 后端预览返回 `ResponseEntity<byte[]>` 原始字节流，不在
 * `Result{code, data}` 信封内，之前靠 `responseReturn: 'body'` 绕过拆包，
 * 是否被全局 `defaultResponseInterceptor` 放行未经核实。
 * 需真机联调一次确认。
 */
export async function previewDocument(id: number): Promise<Blob> {
  const token = useAccessStore().accessToken;
  const response = await fetch(`/api/knowledge/documents/${id}/preview`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    throw new Error(`文档预览失败：${response.status}`);
  }
  return response.blob();
}
export function rollbackDocument(id: number, versionId: number) {
  return requestClient.post<KnowledgeDocument>(
    `/api/knowledge/documents/${id}/versions/${versionId}/rollback`,
  );
}
