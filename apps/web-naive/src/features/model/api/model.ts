import type { Recordable } from '@vben/types';

import { requestClient } from '#/shared/api/request';

import type { PageResult } from './page-result';

export namespace ModelApi {
  export interface ModelItem {
    description?: string;
    displayName?: string;
    id: number;
    isDefault?: string;
    modelConfig?: string;
    modelName: string;
    platformId: number;
    platformName?: string;
    sort?: number;
    /** 后端线格式为数字 1（正常）/ 0（停用）。 */
    status: number;
  }
}

async function getModelPage(params?: Recordable<any>) {
  const { page = 1, pageSize = 10, platformId, ...rest } = params || {};
  const query: Recordable<any> = { pageNo: page, pageSize, ...rest };
  if (platformId) {
    query.platformId = platformId;
  }
  return requestClient.get<PageResult<ModelApi.ModelItem>>(
    '/api/model/model-configurations',
    { params: query },
  );
}

async function createModel(data: Omit<ModelApi.ModelItem, 'id'>) {
  return requestClient.post('/api/model/model-configurations', data);
}

async function updateModel(id: number, data: Partial<ModelApi.ModelItem>) {
  return requestClient.put(`/api/model/model-configurations/${id}`, data);
}

async function deleteModel(id: number) {
  return requestClient.delete(`/api/model/model-configurations/${id}`);
}

async function setDefaultModel(id: number) {
  return requestClient.post(
    '/api/model/model-configurations/set-default',
    null,
    {
      params: { id },
    },
  );
}

async function batchDeleteModel(ids: number[]) {
  return requestClient.post(
    '/api/model/model-configurations/batch-delete',
    ids,
  );
}

export {
  batchDeleteModel,
  createModel,
  deleteModel,
  getModelPage,
  setDefaultModel,
  updateModel,
};
