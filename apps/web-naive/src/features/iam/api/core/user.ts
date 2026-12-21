import type { UserInfo } from '@vben/types';

import { parseExtInfo } from '@vben/utils';

import { requestClient } from '#/shared/api/request';

/**
 * 用户详情（与后端 UserVO 对齐的独立类型，不再复用 @vben/types 的 UserInfo，
 * 后者含前端字段 token/desc/homePath，后端 UserVO 并没有这些字段）。
 * homePath 只在 LoginResponseVO 里，不在这里。
 */
export interface UserDetailInfo {
  address?: string;
  avatar?: string;
  createTime?: string;
  currentRole?: {
    code?: string;
    id?: number;
    name?: string;
  };
  currentTenantId?: number;
  email?: string;
  emailVerified?: boolean | null;
  /** 扩展信息：后端 UserVO 里是 JSON 字符串，到 UserInfo 时再解析成对象 */
  extInfo?: string;
  gender?: string;
  homeTenantId?: number;
  id: number;
  nickName?: string;
  phone?: string;
  remark?: string;
  roleIds?: number[];
  roles?: Array<{
    code?: string;
    id: number;
    name: string;
  }>;
  /** 字符串 '1' 启用 / '0' 停用 */
  status: string;
  subTenants?: Array<{
    currentTenantId?: number;
    homeTenantId?: number;
    tenantId?: number;
    tenantName?: string;
  }>;
  switchMode?: string;
  tenants?: Array<{
    code?: string;
    id: number;
    name: string;
  }>;
  updateTime?: string;
  username: string;
}

/**
 * 后端 UserVO → store / 路由守卫期望的 UserInfo（@vben/types）。
 * 已核实后端 UserVO（shiyu-ai）：没有 realName 字段，只有 nickName，
 * 所以 realName 用 nickName ?? username 兜底；UserVO 也没有
 * desc / homePath / token，用空串占位（token 由 accessStore 另行管理，
 * homePath 缺失时登录跳转回落到默认首页）。
 * roles 由 RoleVO 对象数组压成字符串数组（code 优先，缺 code 用 name），
 * 与 BasicUserInfo.roles: string[] 及守卫 generateAccess 的入参一致。
 * 其余后端字段（id / status / nickName / …）随对象保留，
 * 供 UserInfo 的 index 签名读取。
 */
export function mapUserDetailToUserInfo(detail: UserDetailInfo): UserInfo {
  let extInfo: Record<string, any> | undefined;
  if (detail.extInfo !== undefined && detail.extInfo !== null) {
    try {
      extInfo = parseExtInfo(detail.extInfo);
    } catch {
      extInfo = {};
    }
  }
  return {
    ...detail,
    avatar: detail.avatar ?? '',
    desc: '',
    extInfo,
    homePath: '',
    realName: detail.nickName ?? detail.username,
    // 角色切换下拉需要 id/name 对象，roles 已压成字符串，另存一份。
    roleOptions: (detail.roles ?? []).filter(
      (role) => typeof role.id === 'number',
    ),
    roles: (detail.roles ?? [])
      .map((role) => role.code ?? role.name)
      .filter(
        (code): code is string => typeof code === 'string' && code.length > 0,
      ),
    token: '',
    userId: String(detail.id),
    username: detail.username,
  };
}

/**
 * 获取用户信息（已映射为 UserInfo）
 */
export async function getUserInfoApi(): Promise<UserInfo> {
  const detail = await requestClient.get<UserDetailInfo>(
    '/api/iam/users/detail',
  );
  return mapUserDetailToUserInfo(detail);
}

/**
 * 获取未映射的原始 UserDetailInfo：个人中心页需要 RoleVO 对象数组
 * （id / name / code）做角色下拉，映射后的 UserInfo.roles 只有字符串，
 * 不能满足该处。其他调用方一律用 getUserInfoApi。
 */
export async function getUserDetailApi() {
  return requestClient.get<UserDetailInfo>('/api/iam/users/detail');
}
