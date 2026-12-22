import { useAccessStore } from '@vben/stores';

import { baseRequestClient, requestClient } from '#/shared/api/request';

export interface TenantInfo {
  id: number;
  code?: string;
  name: string;
  pathName?: string;
}

export namespace AuthApi {
  export interface LoginParams {
    password?: string;
    username?: string;
  }

  export interface LoginResult {
    accessToken: string;
    /** 仍在使用种子默认口令时为 true，前端须强制改密后才能进主界面。 */
    mustChangePassword?: boolean;
    homeTenantId?: number;
    currentTenantId?: number;
    switchMode?: string;
    tenantName?: string;
    tenants?: TenantInfo[];
  }

  /**
   * 注册请求：字段与后端 LoginRequest（注册复用）一一对应。
   * 后端 AuthAuthenticationUseCase.register 要求 email / 图形验证码 /
   * 邮箱验证码齐全，缺一不可。
   */
  export interface RegisterParams {
    username: string;
    password: string;
    /** 注册邮箱 */
    email?: string;
    /** 用户输入的图形验证码 */
    captcha: string;
    /** 图形验证码 key（从 /api/iam/auth/captcha 获取） */
    captchaKey: string;
    /** 发到注册邮箱的 6 位验证码 */
    emailCode?: string;
  }

  /**
   * 验证码登录请求：字段与后端 CodeLoginRequest 一一对应。
   * 注意手机号字段名是 phone，不是 phoneNumber。
   */
  export interface CodeLoginParams {
    phone: string;
    /** 短信验证码 */
    code: string;
    /** 图形验证码 key（签发短信验证码时用的那一个） */
    captchaKey: string;
  }

  /** 忘记密码请求：字段与后端 ForgetPasswordRequest 一一对应。 */
  export interface ForgetPasswordParams {
    email?: string;
    newPassword: string;
    /** 邮箱验证码 */
    code: string;
    /** 图形验证码 key（签发邮箱验证码时用的那一个） */
    captchaKey: string;
  }

  /**
   * 发送验证码请求：字段与后端 SendVerificationCodeRequest 一一对应。
   * channel 为 EMAIL 时 recipient 是邮箱，SMS 时是手机号。
   */
  export interface SendVerificationCodeParams {
    channel: 'EMAIL' | 'SMS';
    recipient: string;
    captchaKey: string;
    captchaCode: string;
  }

  /** 图形验证码：与后端 CaptchaVO 一一对应，image 是原始 SVG 字符串。 */
  export interface CaptchaResult {
    key: string;
    image: string;
    expireTime: number;
  }
}

export async function loginApi(data: AuthApi.LoginParams) {
  return requestClient.post<AuthApi.LoginResult>('/api/iam/auth/login', data);
}

export async function registerOptionsApi() {
  return requestClient.get<{ emailVerificationRequired: boolean }>(
    '/api/iam/auth/register-options',
  );
}

export async function registerApi(data: AuthApi.RegisterParams) {
  return requestClient.post<AuthApi.LoginResult>(
    '/api/iam/auth/register',
    data,
  );
}

export async function codeLoginApi(data: AuthApi.CodeLoginParams) {
  return requestClient.post<AuthApi.LoginResult>(
    '/api/iam/auth/code-login',
    data,
  );
}

export async function forgetPasswordApi(data: AuthApi.ForgetPasswordParams) {
  return requestClient.post<boolean>('/api/iam/auth/forget-password', data);
}

export async function sendVerificationCodeApi(
  data: AuthApi.SendVerificationCodeParams,
) {
  return requestClient.post<boolean>(
    '/api/iam/auth/send-verification-code',
    data,
  );
}

export async function captchaApi() {
  return requestClient.get<AuthApi.CaptchaResult>('/api/iam/auth/captcha');
}

export async function logoutApi(accessToken = useAccessStore().accessToken) {
  return baseRequestClient.post(
    '/api/iam/auth/logout',
    {},
    {
      headers: {
        Authorization: accessToken ? `Bearer ${accessToken}` : undefined,
      },
      withCredentials: true,
    },
  );
}

export async function getAccessCodesApi() {
  return requestClient.get<string[]>('/api/iam/auth/codes');
}

export async function switchCurrentRoleApi(roleId: number) {
  return requestClient.post('/api/iam/auth/current-role', { roleId });
}

export async function switchTenantApi(tenantId: number) {
  return requestClient.post<{
    tenants: TenantInfo[];
    userInfo: Record<string, any>;
  }>('/api/iam/auth/switch-tenant', { tenantId });
}

export async function getUserTenantsApi() {
  return requestClient.get<TenantInfo[]>('/api/iam/auth/tenants');
}
