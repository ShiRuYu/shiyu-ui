import { requestClient } from '#/shared/api/request';

export namespace SystemRoleApi {
  export interface SystemRole {
    code?: string;
    createTime?: string;
    id: number;
    name: string;
    permissions?: number[];
    remark?: string;
    /** 角色 VO 的 status 是 Integer（后端 RoleVO），读取侧用 number */
    status: number;
    tenantId?: number;
  }

  /**
   * 角色创建/更新入参（与后端 RoleRequest 对齐）：
   * code 与 tenantId 是后端必填（@NotBlank / @NotNull），
   * status 入参是 String（'1'/'0'）。
   */
  export type RoleCommand = Omit<
    SystemRole,
    'code' | 'createTime' | 'id' | 'status' | 'tenantId'
  > & {
    code: string;
    status?: string;
    tenantId: number;
  };

  /** 角色列表查询参数：以后端 RolePageRequest 为准，只支持 name 模糊查询 */
  export interface RoleListParams {
    page?: number;
    pageSize?: number;
    name?: string;
  }
}

/**
 * 获取角色列表（分页）
 * 直接发后端真实参数名 pageNum/pageSize，不依赖拦截器改写。
 */
async function getRoleList(params: SystemRoleApi.RoleListParams = {}) {
  return requestClient.get<{
    items: SystemRoleApi.SystemRole[];
    total: number;
  }>('/api/iam/roles', {
    params: {
      pageNum: params.page ?? 1,
      pageSize: params.pageSize ?? 10,
      ...(params.name ? { name: params.name } : {}),
    },
  });
}

/**
 * 获取所有角色（下拉选择用）
 */
async function getAllRoles(status: string | undefined, tenantId: number) {
  return requestClient.get<Array<SystemRoleApi.SystemRole>>(
    '/api/iam/roles/all',
    {
      params: { status, tenantId },
    },
  );
}

/**
 * 创建角色
 * @param data 角色数据（code/tenantId 必填）
 */
async function createRole(data: SystemRoleApi.RoleCommand) {
  return requestClient.post('/api/iam/roles', data);
}

/**
 * 更新角色
 *
 * @param id 角色 ID
 * @param data 角色数据（code/tenantId 必填）
 */
async function updateRole(id: number, data: SystemRoleApi.RoleCommand) {
  return requestClient.put(`/api/iam/roles/${id}`, data);
}

async function replaceRoleMenus(
  id: number,
  tenantId: number,
  menuIds: number[],
) {
  return requestClient.post('/api/iam/roles/menus/replace', menuIds, {
    params: { id, tenantId },
  });
}

/**
 * 给角色分配用户（后端 POST /api/iam/roles/users/add）
 * @param id 角色 ID
 * @param tenantId 角色归属租户
 * @param userIds 待分配的用户 ID 列表
 */
async function assignRoleUsers(
  id: number,
  tenantId: number,
  userIds: number[],
) {
  return requestClient.post(
    '/api/iam/roles/users/add',
    { tenantId, userIds },
    { params: { id } },
  );
}

/**
 * 从角色移除用户（后端 POST /api/iam/roles/users/remove）
 * @param id 角色 ID
 * @param tenantId 角色归属租户
 * @param userIds 待移除的用户 ID 列表
 */
async function removeRoleUsers(
  id: number,
  tenantId: number,
  userIds: number[],
) {
  return requestClient.post(
    '/api/iam/roles/users/remove',
    { tenantId, userIds },
    { params: { id } },
  );
}

/**
 * 删除角色
 * @param id 角色 ID
 */
async function deleteRole(id: number) {
  return requestClient.delete(`/api/iam/roles/${id}`);
}

/**
 * 获取角色详情
 */
async function getRoleDetail(id: number, tenantId: number) {
  return requestClient.get<SystemRoleApi.SystemRole>(`/api/iam/roles/${id}`, {
    params: { tenantId },
  });
}

export {
  assignRoleUsers,
  createRole,
  deleteRole,
  getAllRoles,
  getRoleDetail,
  getRoleList,
  removeRoleUsers,
  replaceRoleMenus,
  updateRole,
};
