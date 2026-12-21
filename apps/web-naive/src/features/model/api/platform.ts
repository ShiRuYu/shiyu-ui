import type { Recordable } from '@vben/types';

import { requestClient } from '#/shared/api/request';

import type { PageResult } from './page-result';

export namespace PlatformApi {
  export interface PlatformOption {
    code: string;
    id: number;
    isDefault?: string;
    name: string;
  }

  export interface PlatformItem {
    apiKey?: string;
    clearApiKey?: boolean;
    adapterType?: 'OLLAMA' | 'OPENAI_COMPATIBLE';
    availableModels?: string;
    baseUrl?: string;
    code: string;
    extraConfig?: string;
    id: number;
    isDefault?: string;
    maxRetries?: number;
    maxTokens?: number;
    name: string;
    remark?: string;
    /** 后端线格式为数字 1（正常）/ 0（停用）。 */
    status: number;
    temperature?: number;
  }
}

async function getPlatformPage(params?: Recordable<any>) {
  const { page = 1, pageSize = 10, ...rest } = params || {};
  return requestClient.get<PageResult<PlatformApi.PlatformItem>>(
    '/api/model/platforms',
    { params: { pageNo: page, pageSize, ...rest } },
  );
}

async function createPlatform(data: Omit<PlatformApi.PlatformItem, 'id'>) {
  return requestClient.post('/api/model/platforms', data);
}

async function updatePlatform(
  id: number,
  data: Partial<PlatformApi.PlatformItem>,
) {
  return requestClient.put(`/api/model/platforms/${id}`, data);
}

async function deletePlatform(id: number) {
  return requestClient.delete(`/api/model/platforms/${id}`);
}

async function setDefaultPlatform(id: number) {
  return requestClient.post('/api/model/platforms/set-default', null, {
    params: { id },
  });
}

async function getPlatformOptions() {
  return requestClient.get<PlatformApi.PlatformOption[]>(
    '/api/model/platforms/options',
  );
}

async function reloadPlatforms() {
  return requestClient.post('/api/model/platforms/reload');
}

export {
  createPlatform,
  deletePlatform,
  getPlatformOptions,
  getPlatformPage,
  reloadPlatforms,
  setDefaultPlatform,
  updatePlatform,
};
