import { requestClient } from '#/shared/api/request';

export namespace SystemUserApi {
  export interface UserTenantAssignment {
    tenantId: number;
    tenantName?: string;
    roleId: number;
    roleName?: string;
    roleCode?: string;
  }

  export interface SystemUser {
    address?: string;
    avatar?: string;
    createTime?: string;
    email?: string;
    /**
     * 邮箱是否已验证（与后端 UserVO.emailVerified 对齐）：
     * true=已验证，false=未验证（登录会被拒绝），
     * null/undefined=历史遗留账号（可正常登录）。
     */
    emailVerified?: boolean | null;
    id: number;
    nickName?: string;
    password?: string;
    phone?: string;
    remark?: string;
    roleIds?: number[];
    gender?: string;
    /** 状态与后端 UserVO/UserRequest 一致：字符串 '1' 启用 / '0' 停用 */
    status: string;
    tenantId?: number;
    username: string;
  }

  export type UserCommand = Omit<SystemUser, 'createTime' | 'id'> & {
    tenantId: number;
  };

  /** 新建用户返回：后端 createUser 返回 {id, plainPassword}，密码留空时 plainPassword 为生成的随机密码 */
  export interface CreateUserResult {
    id: number;
    plainPassword?: null | string;
  }

  /** 重置密码返回：后端按约定返回 {password}（一次性明文密码，仅本次可见） */
  export interface ResetPasswordResult {
    password?: string;
  }

  /** 用户列表查询参数：以后端 UserPageRequest 为准，只支持 username 模糊查询；多余字段原样透传 */
  export interface UserListParams {
    page?: number;
    pageSize?: number;
    username?: string;
    [key: string]: unknown;
  }

  /** 分页返回格式 */
  export interface PageResult<T> {
    items: T[];
    total: number;
    pageNum?: number;
    pageSize?: number;
  }
}

/**
 * 获取用户列表数据（分页）
 * 直接发后端真实参数名 pageNum/pageSize，不依赖拦截器改写。
 * 其余过滤字段原样透传给后端（后端 UserPageRequest 目前只认 username，
 * 透传保证以后加过滤字段或调用方多传字段时不会被悄悄丢掉）。
 */
async function getUserList(params: SystemUserApi.UserListParams) {
  const { page, pageSize, ...restParams } = params;
  const data = await requestClient.get<
    | SystemUserApi.PageResult<SystemUserApi.SystemUser>
    | SystemUserApi.SystemUser[]
  >('/api/iam/users', {
    params: {
      pageNum: page ?? 1,
      pageSize: pageSize ?? 10,
      ...restParams,
    },
  });
  if (data && typeof data === 'object' && 'items' in data) {
    return { items: data.items, total: data.total };
  }
  const list = Array.isArray(data) ? data : [];
  return { items: list, total: list.length };
}

/**
 * 获取角色列表（用于用户表单中的角色选择）
 */
async function getRolesForUserForm(tenantId: number) {
  return requestClient.get<Array<{ code: string; id: number; name: string }>>(
    '/api/iam/roles/all',
    { params: { tenantId } },
  );
}

/**
 * 创建用户
 * @param data 用户数据
 * @returns 后端返回 {id, plainPassword}：密码留空时 plainPassword 为系统生成的一次性密码，调用方必须展示一次
 */
async function createUser(data: SystemUserApi.UserCommand) {
  return requestClient.post<SystemUserApi.CreateUserResult>(
    '/api/iam/users',
    data,
  );
}

/**
 * 更新用户
 *
 * @param id 用户 ID
 * @param data 用户数据
 */
async function updateUser(id: number, data: SystemUserApi.UserCommand) {
  return requestClient.put(`/api/iam/users/${id}`, data);
}

/**
 * 删除用户
 * @param id 用户 ID
 */
async function deleteUser(id: number) {
  return requestClient.delete(`/api/iam/users/${id}`);
}

/**
 * 重置用户密码
 * @param id 用户 ID
 * @param password 新密码（传空串时后端生成随机密码并在返回值里返回明文）
 * @returns 按后端约定返回 {password: 一次性明文密码}，调用方必须弹窗展示一次
 */
async function resetUserPassword(id: number, password: string) {
  return requestClient.post<SystemUserApi.ResetPasswordResult>(
    '/api/iam/users/password/reset',
    { password },
    { params: { userId: id } },
  );
}

/**
 * 修改密码（校验旧密码）
 * @param id 用户 ID
 * @param oldPassword 旧密码
 * @param newPassword 新密码
 */
async function changePassword(
  id: number,
  oldPassword: string,
  newPassword: string,
) {
  return requestClient.post(
    '/api/iam/users/password/change',
    {
      oldPassword,
      newPassword,
    },
    { params: { userId: id } },
  );
}

async function getUserOptions() {
  const result = await getUserList({ page: 1, pageSize: 1000 });
  return (result?.items || []).map((u) => ({
    id: u.id,
    nickName: u.nickName || u.username,
  }));
}

async function getUserTenantAssignments(userId: number) {
  return requestClient.get<SystemUserApi.UserTenantAssignment[]>(
    '/api/iam/users/tenant-assignments',
    { params: { userId } },
  );
}

async function replaceUserTenantAssignments(
  userId: number,
  assignments: Array<{ roleId: number; tenantId: number }>,
) {
  return requestClient.post(
    '/api/iam/users/tenant-assignments/replace',
    assignments,
    {
      params: { userId },
    },
  );
}

export {
  changePassword,
  createUser,
  deleteUser,
  getRolesForUserForm,
  getUserList,
  getUserOptions,
  getUserTenantAssignments,
  replaceUserTenantAssignments,
  resetUserPassword,
  updateUser,
};
