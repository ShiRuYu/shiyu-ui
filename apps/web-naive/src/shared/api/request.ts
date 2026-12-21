/**
 * 该文件可自行根据业务逻辑进行调整
 */
import type { RequestClientOptions } from '@vben/request';

import { useAppConfig } from '@vben/hooks';
import { $t } from '@vben/locales';
import { preferences } from '@vben/preferences';
import {
  authenticateResponseInterceptor,
  defaultResponseInterceptor,
  errorMessageResponseInterceptor,
  RequestClient,
} from '@vben/request';
import { useAccessStore } from '@vben/stores';

import { message } from '#/adapter/naive';
import { useAuthStore } from '#/store';

import { applyDeleteMethodOverride } from './method-override';

const { apiURL } = useAppConfig(import.meta.env, import.meta.env.PROD);
// Domain facades own the complete `/api/{domain}` path. Keep the client
// origin-only so the `/api` prefix is not duplicated in dev or production.
const requestBaseURL = apiURL === '/api' ? '' : apiURL;
let reAuthenticationPromise: null | Promise<void> = null;

/**
 * 后端分页参数名并不统一（已按后端代码核实，HEAD 9875686）：
 * 以下 4 个列表接口用 pageNo，其他分页接口用 pageNum：
 * - GET /api/agent/agents（AgentDefinitionController）
 * - GET /api/agent/intents（IntentDefController）
 * - GET /api/model/model-configurations（AiModelController）
 * - GET /api/model/platforms（AiPlatformController）
 * 其余分页接口（教育、IAM、知识等）经核查均用 pageNum。
 * 调用方传 page 时按目标路径改写为正确的参数名；调用方已显式传正确
 * 参数名时不动它（agent/model 的 4 个调用方目前已显式传 pageNo）。
 */
const PAGE_NO_PATHS = [
  '/api/agent/agents',
  '/api/agent/intents',
  '/api/model/model-configurations',
  '/api/model/platforms',
];

function getPageParamName(url?: string): 'pageNo' | 'pageNum' {
  const path = (url ?? '').split('?')[0] ?? '';
  const usesPageNo = PAGE_NO_PATHS.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
  return usesPageNo ? 'pageNo' : 'pageNum';
}

/** 分页页码归一化：数字直接取用，vxe-grid 风格的 page 对象取 currentPage，非法值回落到 1。 */
function normalizePageValue(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (value && typeof value === 'object') {
    const currentPage = (value as { currentPage?: unknown }).currentPage;
    if (typeof currentPage === 'number' && Number.isFinite(currentPage)) {
      return currentPage;
    }
  }
  return 1;
}

/**
 * 后端业务错误码（BizResultCode）→ 面向用户的友好文案。
 * 只按 code 映射，绝不直接展示后端 error/message 原文；未列出的 code
 * 一律按内部错误处理，不透出后端细节。
 */
const BIZ_ERROR_MESSAGES: Record<number, string> = {
  10001: '该用户已存在。',
  10002: '用户名或密码错误，请重试。',
  10003: '验证码错误，请重新输入。',
  10004: '密码验证失败，请重试。',
  10005: '角色不存在。',
  10006: '请求参数有误，请检查后重试。',
  10007: '请求参数有误，请检查后重试。',
  10008: '请求处理失败，请稍后再试。',
  10009: '操作失败，请稍后再试。',
  11003: '无权限执行此操作，请联系管理员。',
  11004: '越权操作，已拒绝。',
  11005: '您目前暂无此角色或已被禁用，请联系管理员。',
  11006: '非法操作，已拒绝。',
  30001: '预览环境不支持此操作。',
};

/**
 * 按 code 映射错误文案。优先取响应体里的业务 code，其次取 HTTP 状态码；
 * 无响应（如网络错误、超时）时沿用框架已按场景映射好的 msg。
 * 后端 error/message 原文一律不透出。
 */
function getFriendlyErrorMessage(fallbackMsg: string, error: any): string {
  const responseData = error?.response?.data ?? {};
  const code: unknown = responseData?.code ?? error?.response?.status;
  if (typeof code !== 'number') {
    return fallbackMsg;
  }
  if (code in BIZ_ERROR_MESSAGES) {
    // `in` 已保证该 code 有映射，`??` 只是满足 noUncheckedIndexedAccess
    // 下 string | undefined 的返回类型，实际不会走到 fallback。
    return BIZ_ERROR_MESSAGES[code] ?? fallbackMsg;
  }
  switch (code) {
    case 400: {
      return $t('ui.fallback.http.badRequest');
    }
    case 401: {
      return $t('ui.fallback.http.unauthorized');
    }
    case 403: {
      return $t('ui.fallback.http.forbidden');
    }
    case 404: {
      return $t('ui.fallback.http.notFound');
    }
    case 408: {
      return $t('ui.fallback.http.requestTimeout');
    }
    case 409: {
      return $t('ui.fallback.http.conflict');
    }
    case 422: {
      return $t('ui.fallback.http.unprocessableContent');
    }
    case 429: {
      return $t('ui.fallback.http.tooManyRequests');
    }
    default: {
      return $t('ui.fallback.http.internalServerError');
    }
  }
}

function createRequestClient(baseURL: string, options?: RequestClientOptions) {
  const client = new RequestClient({
    ...options,
    baseURL,
  });

  /**
   * 重新认证逻辑
   */
  async function doReAuthenticate() {
    if (reAuthenticationPromise) {
      return reAuthenticationPromise;
    }

    reAuthenticationPromise = (async () => {
      console.warn('Access token or refresh token is invalid or expired. ');
      const accessStore = useAccessStore();
      const authStore = useAuthStore();
      accessStore.setAccessToken(null);
      if (
        preferences.app.loginExpiredMode === 'modal' &&
        accessStore.isAccessChecked
      ) {
        accessStore.setLoginExpired(true);
      } else {
        // The session is already invalid, so do not issue another protected
        // logout request that can produce a second 401 and duplicate message.
        await authStore.logout(true, false);
      }
    })();

    try {
      await reAuthenticationPromise;
    } finally {
      reAuthenticationPromise = null;
    }
  }

  /**
   * 刷新 token 逻辑已删除（死代码，见 P0-7 / P1-4 / P2-1）：
   * preferences.app.enableRefreshToken 明确为 false，且后端不签发 refresh token。
   * 旧实现用无拦截器的 baseRequestClient 取 `resp.data?.data ?? resp.data`，
   * 刷新失败时（HTTP 200 + Result.fail，data 为 null）`??` 会回退到整个响应体
   * 对象，于是把一个对象写进 accessToken，后续请求带上 `Bearer [object Object]`。
   * authenticateResponseInterceptor 的类型仍要求传入该回调，这里给一个
   * fail-closed 的占位实现：若将来要开启刷新，必须先实现真正的刷新逻辑，
   * 并校验新 token 是字符串且刷新成功，再改 flag。
   */
  async function doRefreshToken(): Promise<string> {
    throw new Error(
      'Token refresh is disabled: enableRefreshToken is false and the backend issues no refresh token.',
    );
  }

  function formatToken(token: null | string) {
    return token ? `Bearer ${token}` : null;
  }

  // 请求头处理
  client.addRequestInterceptor({
    fulfilled: async (config) => {
      const accessStore = useAccessStore();

      applyDeleteMethodOverride(config);
      config.headers.Authorization = formatToken(accessStore.accessToken);
      config.headers['Accept-Language'] = preferences.app.locale;

      // 统一分页参数：框架使用 page/pageSize，后端使用 pageNum/pageNo
      // 在请求发出前按目标路径把 page 改写为正确的参数名。
      // 先浅拷贝 params：不要原地修改调用方传入的 params 对象。
      if (config.params) {
        const params: Record<string, any> = { ...config.params };
        config.params = params;

        const pageParam = getPageParamName(config.url);
        const otherParam = pageParam === 'pageNo' ? 'pageNum' : 'pageNo';
        if (pageParam in params) {
          params[pageParam] = normalizePageValue(params[pageParam]);
        } else if (otherParam in params) {
          params[pageParam] = normalizePageValue(params[otherParam]);
          delete params[otherParam];
        } else if ('page' in params) {
          params[pageParam] = normalizePageValue(params.page);
        }
        // 目标参数已确定后，残留的通用 page 不再发送
        if (pageParam in params) {
          delete params.page;
        }
      }

      return config;
    },
  });

  // 处理返回的响应数据格式
  client.addResponseInterceptor(
    defaultResponseInterceptor({
      codeField: 'code',
      dataField: 'data',
      successCode: 200,
    }),
  );

  // token过期的处理
  client.addResponseInterceptor(
    authenticateResponseInterceptor({
      client,
      doReAuthenticate,
      doRefreshToken,
      enableRefreshToken: preferences.app.enableRefreshToken,
      formatToken,
      successCode: 200,
    }),
  );

  // 通用的错误处理,如果没有进入上面的错误处理逻辑，就会进入这里
  // 按 code 映射友好文案：后端 error/message 原文一律不直接弹给用户，
  // 内部错误只显示通用提示，不透出后端细节。
  client.addResponseInterceptor(
    errorMessageResponseInterceptor((msg: string, error) => {
      message.error(getFriendlyErrorMessage(msg, error));
    }),
  );

  return client;
}

export const requestClient = createRequestClient(requestBaseURL, {
  responseReturn: 'data',
});

export const baseRequestClient = new RequestClient({ baseURL: requestBaseURL });
