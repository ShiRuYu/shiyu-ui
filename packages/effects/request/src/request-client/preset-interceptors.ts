import type { RequestClient } from './request-client';
import type { MakeErrorMessageFn, ResponseInterceptorConfig } from './types';

import { $t } from '@vben/locales';
import { isFunction } from '@vben/utils';

import axios from 'axios';

export const defaultResponseInterceptor = ({
  codeField = 'code',
  dataField = 'data',
  successCode = 200,
}: {
  /** 响应数据中代表访问结果的字段名 */
  codeField: string;
  /** 响应数据中装载实际数据的字段名，或者提供一个函数从响应数据中解析需要返回的数据 */
  dataField: ((response: any) => any) | string;
  /** 当codeField所指定的字段值与successCode相同时，代表接口访问成功。如果提供一个函数，则返回true代表接口访问成功 */
  successCode: ((code: any) => boolean) | number | string;
}): ResponseInterceptorConfig => {
  return {
    fulfilled: (response) => {
      const { config, data: responseData, status } = response;

      if (config.responseReturn === 'raw') {
        return response;
      }

      if (status >= 200 && status < 400) {
        if (config.responseReturn === 'body') {
          return responseData;
        } else if (
          isFunction(successCode)
            ? successCode(responseData[codeField])
            : responseData[codeField] === successCode
        ) {
          return isFunction(dataField)
            ? dataField(responseData)
            : responseData[dataField];
        }
      }
      throw Object.assign({}, response, { response });
    },
  };
};

export const authenticateResponseInterceptor = ({
  client,
  doReAuthenticate,
  doRefreshToken,
  enableRefreshToken,
  formatToken,
}: {
  client: RequestClient;
  doReAuthenticate: () => Promise<void>;
  doRefreshToken: () => Promise<string>;
  enableRefreshToken: boolean;
  formatToken: (token: string) => null | string;
  successCode?: ((code: any) => boolean) | number | string;
}): ResponseInterceptorConfig => {
  return {
    rejected: async (error) => {
      const { config, response } = error;

      // 检查是否是 401 错误（HTTP 状态码或响应体中的 code）
      const isHttp401 = response?.status === 401;
      const isBodyCode401 = response?.data?.code === 401;

      if (!isHttp401 && !isBodyCode401) {
        throw error;
      }

      // A public request (for example, a failed login) has no session to
      // expire. Keep it in the normal error flow so the caller gets feedback.
      if (!config?.headers?.Authorization) {
        throw error;
      }

      // 判断是否启用了 refreshToken 功能
      // 如果没有启用或者已经是重试请求了，直接跳转到重新登录
      if (!enableRefreshToken || config.__isRetryRequest) {
        await doReAuthenticate();
        error.__handledByAuth = true;
        throw error;
      }
      // 如果正在刷新 token，则将请求加入队列，等待刷新完成
      if (client.isRefreshing) {
        return new Promise((resolve, reject) => {
          client.refreshTokenQueue.push(
            (newToken: string, refreshError?: unknown) => {
              if (refreshError) {
                reject(refreshError);
                return;
              }
              config.headers.Authorization = formatToken(newToken);
              config.__isRetryRequest = true;
              resolve(client.request(config.url, { ...config }));
            },
          );
        });
      }

      // 标记开始刷新 token
      client.isRefreshing = true;
      // 标记当前请求为重试请求，避免无限循环
      config.__isRetryRequest = true;

      try {
        const newToken = await doRefreshToken();
        error.config.headers = error.config.headers ?? {};
        error.config.headers.Authorization = formatToken(newToken);

        // 处理队列中的请求
        const queuedRequests = client.refreshTokenQueue;
        client.refreshTokenQueue = [];
        queuedRequests.forEach((callback) => callback(newToken));

        return client.request(error.config.url, { ...error.config });
      } catch (refreshError) {
        // 如果刷新 token 失败，处理错误（如强制登出或跳转登录页面）
        const queuedRequests = client.refreshTokenQueue;
        client.refreshTokenQueue = [];
        queuedRequests.forEach((callback) => callback('', refreshError));
        console.error('Refresh token failed, please login again.');
        await doReAuthenticate();

        if (refreshError && typeof refreshError === 'object') {
          Object.assign(refreshError, { __handledByAuth: true });
        }
        throw refreshError;
      } finally {
        client.isRefreshing = false;
      }
    },
  };
};

export const errorMessageResponseInterceptor = (
  makeErrorMessage?: MakeErrorMessageFn,
): ResponseInterceptorConfig => {
  return {
    rejected: (error: any) => {
      if (axios.isCancel(error)) {
        return Promise.reject(error);
      }

      // Session expiry has already initiated a single redirect/re-auth flow.
      // Showing a generic 401 toast here duplicates that feedback.
      if (error?.__handledByAuth) {
        return Promise.reject(error);
      }

      const err: string = error?.toString?.() ?? '';
      let errMsg = '';
      if (err?.includes('Network Error')) {
        errMsg = $t('ui.fallback.http.networkError');
      } else if (error?.message?.includes?.('timeout')) {
        errMsg = $t('ui.fallback.http.requestTimeout');
      }
      if (errMsg) {
        makeErrorMessage?.(errMsg, error);
        return Promise.reject(error);
      }

      let errorMessage: string;
      // 优先使用 HTTP 状态码，如果没有则使用响应体中的 code
      const status = error?.response?.status ?? error?.response?.data?.code;

      switch (status) {
        case 400: {
          errorMessage = $t('ui.fallback.http.badRequest');
          break;
        }
        case 401: {
          errorMessage = $t('ui.fallback.http.unauthorized');
          break;
        }
        case 403: {
          errorMessage = $t('ui.fallback.http.forbidden');
          break;
        }
        case 404: {
          errorMessage = $t('ui.fallback.http.notFound');
          break;
        }
        case 408: {
          errorMessage = $t('ui.fallback.http.requestTimeout');
          break;
        }
        case 409: {
          errorMessage = $t('ui.fallback.http.conflict');
          break;
        }
        case 422: {
          errorMessage = $t('ui.fallback.http.unprocessableContent');
          break;
        }
        case 429: {
          errorMessage = $t('ui.fallback.http.tooManyRequests');
          break;
        }
        default: {
          errorMessage = $t('ui.fallback.http.internalServerError');
        }
      }
      makeErrorMessage?.(errorMessage, error);
      return Promise.reject(error);
    },
  };
};
