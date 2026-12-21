/**
 * 魔搭等网关拦截 DELETE 方法（返回 403）：统一改以 POST 发送并带
 * X-HTTP-Method-Override 头，后端 HiddenHttpMethodFilter 还原为 DELETE
 * 后再匹配控制器与权限注解。仅改写 DELETE，其余方法原样透传。
 */
export function applyDeleteMethodOverride(config: {
  headers: Record<string, unknown>;
  method?: string;
}): void {
  if ((config.method ?? '').toLowerCase() === 'delete') {
    config.method = 'post';
    config.headers['X-HTTP-Method-Override'] = 'DELETE';
  }
}

