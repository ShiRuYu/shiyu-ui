import type { Router } from 'vue-router';

import { LOGIN_PATH } from '@vben/constants';
import { preferences } from '@vben/preferences';
import { useAccessStore, useUserStore } from '@vben/stores';
import { startProgress, stopProgress } from '@vben/utils';

import { accessRoutes, coreRouteNames } from '#/router/routes';
import { useAuthStore } from '#/store';
import {
  CHANGE_PASSWORD_PATH,
  isMustChangePassword,
} from '#/store/must-change-password';

import { generateAccess } from './access';

/**
 * 安全解码 URL 片段：非法百分号编码（如 %E0%A4%A）会让 decodeURIComponent
 * 抛 URIError，守卫里未捕获会直接中断本次导航。解码失败时回退默认首页。
 */
function safeDecodeURIComponent(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return preferences.app.defaultHomePath;
  }
}

/**
 * 通用守卫配置
 * @param router
 */
function setupCommonGuard(router: Router) {
  // 记录已经加载的页面
  const loadedPaths = new Set<string>();

  router.beforeEach((to) => {
    to.meta.loaded = loadedPaths.has(to.path);

    // 页面加载进度条
    if (!to.meta.loaded && preferences.transition.progress) {
      startProgress();
    }
    return true;
  });

  router.afterEach((to) => {
    // 记录页面是否加载,如果已经加载，后续的页面切换动画等效果不在重复执行

    loadedPaths.add(to.path);

    // 关闭页面加载进度条
    if (preferences.transition.progress) {
      stopProgress();
    }
  });
}

/**
 * 权限访问守卫配置
 * @param router
 */
function setupAccessGuard(router: Router) {
  router.beforeEach(async (to, from) => {
    const accessStore = useAccessStore();
    const userStore = useUserStore();
    const authStore = useAuthStore();

    // 强制改密未完成：除改密页与登录页外一律拦截回改密页，
    // 刷新、直达 URL、登录页带 token 跳转都绕不过。
    if (
      accessStore.accessToken &&
      isMustChangePassword() &&
      to.path !== CHANGE_PASSWORD_PATH &&
      to.path !== LOGIN_PATH
    ) {
      return { path: CHANGE_PASSWORD_PATH, replace: true };
    }
    if (
      to.path === LOGIN_PATH &&
      accessStore.accessToken &&
      isMustChangePassword()
    ) {
      return { path: CHANGE_PASSWORD_PATH, replace: true };
    }

    // 基本路由，这些路由不需要进入权限拦截
    if (coreRouteNames.includes(to.name as string)) {
      if (to.meta.ignoreAccess) {
        return true;
      }
      if (to.path === LOGIN_PATH && accessStore.accessToken) {
        return safeDecodeURIComponent(
          (to.query?.redirect as string) ||
            userStore.userInfo?.homePath ||
            preferences.app.defaultHomePath,
        );
      }
      // 认证相关路由（/auth/*）直接放行，无需生成菜单
      if (to.path.startsWith('/auth')) {
        return true;
      }
      // 其他核心路由（如个人中心）：已完成访问检查时直接放行，否则继续执行后续逻辑（菜单生成）
      if (accessStore.isAccessChecked) {
        return true;
      }
      // 未完成访问检查，继续后续逻辑（token 检查、菜单生成）
    }

    // accessToken 检查
    if (!accessStore.accessToken) {
      // 明确声明忽略权限访问权限，则可以访问
      if (to.meta.ignoreAccess) {
        return true;
      }

      // 没有访问权限，跳转登录页面
      if (to.fullPath !== LOGIN_PATH) {
        return {
          path: LOGIN_PATH,
          // 如不需要，直接删除 query
          query:
            to.fullPath === preferences.app.defaultHomePath
              ? {}
              : { redirect: encodeURIComponent(to.fullPath) },
          // 携带当前跳转的页面，登录后重新跳转该页面
          replace: true,
        };
      }
      return to;
    }

    // 是否已经生成过动态路由
    if (accessStore.isAccessChecked) {
      return true;
    }
    // 生成路由表
    // 当前登录用户拥有的角色标识列表
    // 用户信息拉取失败（如 token 已失效）时直接回登录页：只返回这一次
    // 重定向，不再继续生成菜单，也不另行 router.push，避免两次导航
    // 动作与未处理 rejection。先清掉失效 token，否则登录页守卫见
    // token 仍在会立刻跳回首页，造成登录页/首页来回跳转。
    let userInfo = userStore.userInfo;
    if (!userInfo) {
      try {
        userInfo = await authStore.fetchUserInfo();
      } catch (error) {
        console.error('Failed to fetch user info', error);
        accessStore.setAccessToken(null);
        return {
          path: LOGIN_PATH,
          replace: true,
        };
      }
    }
    await authStore.refreshTenantInfo();
    const userRoles = userInfo?.roles ?? [];

    // 生成菜单和路由
    let accessibleMenus;
    let accessibleRoutes;
    try {
      const accessResult = await generateAccess({
        roles: userRoles,
        router,
        // 则会在菜单中显示，但是访问会被重定向到403
        routes: accessRoutes,
      });
      accessibleMenus = accessResult.accessibleMenus;
      accessibleRoutes = accessResult.accessibleRoutes;
    } catch (error) {
      console.error('Failed to load accessible menus', error);
      accessStore.setAccessMenus([]);
      accessStore.setAccessRoutes([]);
      accessStore.setIsAccessChecked(false);
      return {
        path: '/menu-load-error',
        query: { redirect: to.fullPath },
        replace: true,
      };
    }

    // 保存菜单信息和路由信息
    accessStore.setAccessMenus(accessibleMenus);
    accessStore.setAccessRoutes(accessibleRoutes);
    accessStore.setIsAccessChecked(true);
    const redirectPath = (from.query.redirect ??
      (to.path === preferences.app.defaultHomePath
        ? userInfo?.homePath || preferences.app.defaultHomePath
        : to.fullPath)) as string;

    return {
      ...router.resolve(safeDecodeURIComponent(redirectPath)),
      replace: true,
    };
  });
}

/**
 * 项目守卫配置
 * @param router
 */
function createRouterGuard(router: Router) {
  /** 通用 */
  setupCommonGuard(router);
  /** 权限访问 */
  setupAccessGuard(router);
}

export { createRouterGuard };
