import { requestClient } from '#/shared/api/request';

export namespace AgentAdminApi {
  export interface AgentVO {
    id: number;
    agentId: string;
    name: string;
    description: string;
    currentVersion: string;
    status: number;
    statusDesc?: string;
    createTime: string;
    updateTime: string;
  }

  export interface AgentDetailVO extends AgentVO {
    versions: AgentVersionVO[];
  }

  export interface AgentVersionVO {
    id: number;
    agentId: string;
    versionNumber: string;
    description: string;
    status: number;
    statusDesc?: string;
    createTime: string;
    updateTime: string;
  }

  export interface AgentRequest {
    agentId: string;
    name: string;
    description?: string;
    status?: number;
  }
}

// ========== Agent 定义管理 (AgentDefinitionController: /api/agent/agents) ==========

/** 分页查询 */
async function getAgentPage(params: {
  name?: string;
  page: number;
  pageSize: number;
  status?: number;
}) {
  return requestClient.get<PageResult<AgentAdminApi.AgentVO>>(
    '/api/agent/agents',
    {
      params: {
        name: params.name,
        pageNo: params.page,
        pageSize: params.pageSize,
        status: params.status,
      },
    },
  );
}

/** 根据 ID 查询详情 */
async function getAgentById(id: number) {
  return requestClient.get<AgentAdminApi.AgentDetailVO>(
    `/api/agent/agents/${id}`,
  );
}

/**
 * 查询所有 Agent 列表。
 *
 * 不再调 `/api/agent/agents/definitions`：它返回的 `AgentDefinition` 只有
 * agentId/name/...，没有 `id`/`status`，调用方取到的 `o.id` 恒为
 * `undefined` 且停用过滤恒为真。改用分页接口 `getAgentPage`，其
 * `AgentVO` 带 `id`/`status`，用 `agentId` 做业务值。分页拉取直至总数，
 * 避免单页截断。
 */
async function getAgentListAll(): Promise<AgentAdminApi.AgentVO[]> {
  const items: AgentAdminApi.AgentVO[] = [];
  let page = 1;
  const pageSize = 100;
  for (;;) {
    const result = await getAgentPage({ page, pageSize });
    const pageItems = result?.items ?? [];
    items.push(...pageItems);
    const total = result?.total ?? pageItems.length;
    if (items.length >= total || pageItems.length === 0) break;
    page += 1;
  }
  return items;
}

/** 新增 Agent */
async function createAgent(data: AgentAdminApi.AgentRequest) {
  return requestClient.post<AgentAdminApi.AgentVO>('/api/agent/agents', data);
}

/** 修改 Agent */
async function updateAgent(id: number, data: AgentAdminApi.AgentRequest) {
  return requestClient.put<AgentAdminApi.AgentVO>(
    `/api/agent/agents/${id}`,
    data,
  );
}

/** 删除 Agent */
async function deleteAgent(id: number) {
  return requestClient.delete(`/api/agent/agents/${id}`);
}

/** 切换 Agent 状态 */
async function toggleAgentStatus(id: number, status: number) {
  return requestClient.post('/api/agent/agents/status', null, {
    params: { id, status },
  });
}

export interface PageResult<T> {
  items: T[];
  total: number;
}

export {
  createAgent,
  deleteAgent,
  getAgentById,
  getAgentListAll,
  getAgentPage,
  toggleAgentStatus,
  updateAgent,
};
