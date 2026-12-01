import { requestClient } from '#/shared/api/request';

export namespace AuthCodeApi {
  export interface AuthCodeItem {
    id: number;
    code: string;
    name: string;
    module: string;
    resource: string;
    action: string;
    status: number;
    createTime: string;
  }

  export interface AuthCodeOption {
    id: number;
    name: string;
    code: string;
    module: string;
    resource: string;
    action: string;
  }

  /** 权限码创建/更新入参：后端 AuthCodeRequest 只有 code/name 两个字段 */
  export interface AuthCodeCommand {
    code: string;
    name: string;
  }

  /** 权限码列表查询参数：以后端 AuthCodePageRequest 为准，支持 code/name */
  export interface AuthCodePageParams {
    code?: string;
    name?: string;
    page?: number;
    pageSize?: number;
  }
}

async function getAuthCodePage(params: AuthCodeApi.AuthCodePageParams = {}) {
  return requestClient.get<{
    items: AuthCodeApi.AuthCodeItem[];
    total: number;
  }>(
    '/api/iam/auth-codes',
    // 直接发后端真实参数名 pageNum/pageSize，不依赖拦截器改写。
    {
      params: {
        pageNum: params.page ?? 1,
        pageSize: params.pageSize ?? 10,
        ...(params.code ? { code: params.code } : {}),
        ...(params.name ? { name: params.name } : {}),
      },
    },
  );
}

/** 创建权限码 */
async function createAuthCode(data: AuthCodeApi.AuthCodeCommand) {
  return requestClient.post('/api/iam/auth-codes', data);
}

/**
 * 更新权限码：入参收窄为 {code, name}，后端只认这两个字段，
 * 发 status 等多余字段会被静默忽略。
 */
async function updateAuthCode(
  id: number,
  data: Partial<AuthCodeApi.AuthCodeCommand>,
) {
  return requestClient.put(`/api/iam/auth-codes/${id}`, data);
}

/** 删除权限码 */
async function deleteAuthCode(id: number) {
  return requestClient.delete(`/api/iam/auth-codes/${id}`);
}

async function getRoleAuthCodes(roleId: number, tenantId: number) {
  return requestClient.get<string[]>('/api/iam/auth-codes/roles/list', {
    params: { roleId, tenantId },
  });
}

async function getAuthCodeOptions() {
  return requestClient.get<AuthCodeApi.AuthCodeOption[]>(
    '/api/iam/auth-codes/options',
  );
}

async function replaceRoleAuthCodes(
  roleId: number,
  tenantId: number,
  authCodes: string[],
) {
  return requestClient.post('/api/iam/auth-codes/roles/replace', authCodes, {
    params: { roleId, tenantId },
  });
}

export {
  createAuthCode,
  deleteAuthCode,
  getAuthCodeOptions,
  getAuthCodePage,
  getRoleAuthCodes,
  replaceRoleAuthCodes,
  updateAuthCode,
};
