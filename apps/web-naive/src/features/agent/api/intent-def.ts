import type { Recordable } from '@vben/types';

import { requestClient } from '#/shared/api/request';

export namespace IntentDefApi {
  /**
   * 与后端 `IntentDefVO` 对齐：只有 id/agentId/code/name/category/
   * description/status/createTime/updateTime。注意后端 VO 的 `status` 是
   * String（生成的 OpenAPI 快照亦然），与 Request 的 Integer `status`
   * 不同；不要把 `priority`/`confidenceThreshold`/`targetNode`/`enabled`
   * 放进 VO——后端从不返回它们，列表列会恒为空。
   */
  export interface IntentDefVO {
    id: number;
    agentId: string;
    code: string;
    name: string;
    description: string;
    category: string;
    status: string;
    createTime: string;
    updateTime: string;
  }

  /**
   * 与后端 `IntentDefRequest` 对齐：agentId/code/name 必填；后端没有
   * examples/requireSlotFilling/slots/parameterMapping/slotDefaults/
   * enabled，Jackson 会静默丢弃这些字段，故前端不再发送。
   */
  export interface IntentDefRequest {
    agentId: string;
    code: string;
    name: string;
    description?: string;
    category?: string;
    priority?: number;
    confidenceThreshold?: number;
    targetNode?: string;
    status?: number;
  }
}

function assertAgentId(data: IntentDefApi.IntentDefRequest) {
  if (!data.agentId || !data.agentId.trim()) {
    throw new Error('所属 Agent 不能为空');
  }
}

async function getIntentDefPage(params?: Recordable<any>) {
  const { page = 1, pageSize = 10, ...rest } = params || {};
  return requestClient.get('/api/agent/intents', {
    params: { pageNo: page, pageSize, ...rest },
  });
}

async function createIntentDef(data: IntentDefApi.IntentDefRequest) {
  assertAgentId(data);
  return requestClient.post<IntentDefApi.IntentDefVO>(
    '/api/agent/intents',
    data,
  );
}

async function updateIntentDef(
  id: number,
  data: IntentDefApi.IntentDefRequest,
) {
  assertAgentId(data);
  return requestClient.put<IntentDefApi.IntentDefVO>(
    `/api/agent/intents/${id}`,
    data,
  );
}

async function deleteIntentDef(id: number) {
  return requestClient.delete(`/api/agent/intents/${id}`);
}

async function batchDeleteIntentDef(ids: number[]) {
  return requestClient.delete('/api/agent/intents', { data: ids });
}

export {
  batchDeleteIntentDef,
  createIntentDef,
  deleteIntentDef,
  getIntentDefPage,
  updateIntentDef,
};
