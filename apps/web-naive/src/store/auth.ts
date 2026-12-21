import type { Recordable, UserInfo } from '@vben/types';

import { ref } from 'vue';
import { useRouter } from 'vue-router';

import { LOGIN_PATH } from '@vben/constants';
import { preferences } from '@vben/preferences';
import { resetAllStores, useAccessStore, useUserStore } from '@vben/stores';

import { defineStore } from 'pinia';

import { notification } from '#/adapter/naive';
import {
  getAccessCodesApi,
  getUserInfoApi,
  getUserTenantsApi,
  loginApi,
  logoutApi,
  switchCurrentRoleApi,
  switchTenantApi,
} from '#/features/iam';

import {
  CHANGE_PASSWORD_PATH,
  setMustChangePassword,
} from './must-change-password';

export const useAuthStore = defineStore('auth', () => {
  const accessStore = useAccessStore();
  const userStore = useUserStore();
  const router = useRouter();
  const loginLoading = ref(false);

  /**
   * 登录成功后建立会话（普通登录与验证码登录共用，入参与 loginApi /
   * codeLoginApi 的返回值同形，都是后端 LoginResponseVO）：
   * 写 token → 写租户上下文 → 并行拉用户信息 / 权限码 → 跳首页。
   * 后置步骤任一失败都不能留下“半登录”态：token 已写入，
   * 用户信息 / 权限码没拿到就直接清掉刚写入的 token 再抛错，
   * 让调用方按登录失败处理，而不是带着有效 token 停在首页。
   */
  async function establishSession(
    loginResult: Awaited<ReturnType<typeof loginApi>>,
    onSuccess?: () => Promise<void> | void,
  ) {
    if (!loginResult.accessToken) {
      throw new Error('登录响应缺少访问令牌');
    }
    accessStore.setAccessToken(loginResult.accessToken);

    if (loginResult.tenants) userStore.setTenants(loginResult.tenants);
    if (
      loginResult.currentTenantId !== null &&
      loginResult.currentTenantId !== undefined
    ) {
      userStore.setCurrentTenant(
        loginResult.currentTenantId,
        loginResult.tenantName ?? '',
      );
    }
    if (
      loginResult.homeTenantId !== null &&
      loginResult.homeTenantId !== undefined
    ) {
      userStore.setHomeTenant(loginResult.homeTenantId);
    }

    let userInfo: UserInfo;
    let accessCodes: string[];
    try {
      [userInfo, accessCodes] = await Promise.all([
        fetchUserInfo(),
        getAccessCodesApi(),
      ]);
    } catch (error) {
      accessStore.setAccessToken(null);
      throw error;
    }

    userStore.setUserInfo(userInfo);
    accessStore.setAccessCodes(accessCodes);

    // 种子默认口令未改：不进主界面，强制跳改密页；标记持久化，
    // 路由守卫据此拦截一切其他页面，刷新也绕不过。
    setMustChangePassword(loginResult.mustChangePassword === true);
    if (loginResult.mustChangePassword) {
      accessStore.setLoginExpired(false);
      await router.replace(CHANGE_PASSWORD_PATH);
      notification.warning({
        content: '请先修改默认密码',
        description: '当前仍在使用初始密码，修改后才能进入系统',
        duration: 5000,
      });
      return { userInfo };
    }

    if (accessStore.loginExpired) {
      accessStore.setLoginExpired(false);
    } else {
      onSuccess
        ? await onSuccess()
        : await router.push(
            userInfo.homePath || preferences.app.defaultHomePath,
          );
    }

    if (userInfo?.realName) {
      notification.success({
        content: '登录成功',
        description: `欢迎回来，${userInfo.realName}`,
        duration: 3000,
      });
    }

    return { userInfo };
  }

  async function authLogin(
    params: Recordable<any>,
    onSuccess?: () => Promise<void> | void,
  ) {
    let userInfo: null | UserInfo = null;
    try {
      loginLoading.value = true;
      const loginResult = await loginApi(params);

      if (loginResult.accessToken) {
        userInfo = (await establishSession(loginResult, onSuccess)).userInfo;
      }
    } finally {
      loginLoading.value = false;
    }

    return { userInfo };
  }

  async function logout(redirect = true, requestServer = true) {
    if (requestServer) {
      try {
        await logoutApi(accessStore.accessToken);
      } catch {
        // Ignore logout failures and clear local state.
      }
    }
    resetAllStores();
    setMustChangePassword(false);
    accessStore.setLoginExpired(false);

    // 已经在登录页时不能再带 redirect：此时 currentRoute.fullPath 就是登录页本身，
    // 再编码一层会得到「登录页?redirect=编码后的登录页」，下一次又在这个基础上再包一层，
    // 反复登出会让 URL 逐跳变长，且没有上限。
    // On the login page the current route is the login page itself, so carrying it as
    // `redirect` would nest one more encoded layer on every repeat.
    const currentRoute = router.currentRoute.value;
    const alreadyOnLogin = currentRoute.path === LOGIN_PATH;

    // 回登录页带上当前路由地址
    await router.replace({
      path: LOGIN_PATH,
      query:
        redirect && !alreadyOnLogin
          ? { redirect: encodeURIComponent(currentRoute.fullPath) }
          : {},
    });
  }

  async function fetchUserInfo() {
    const userInfo = await getUserInfoApi();
    userStore.setUserInfo(userInfo);
    return userInfo;
  }

  async function refreshTenantInfo() {
    try {
      const tenants = await getUserTenantsApi();
      if (Array.isArray(tenants)) userStore.setTenants(tenants);
    } catch {
      // Ignore refresh errors.
    }
  }

  async function switchTenant(tenantId: number) {
    try {
      const context = await switchTenantApi(tenantId);
      const tenant = userStore.tenants.find((item) => item.id === tenantId);
      userStore.setCurrentTenant(tenantId, tenant?.name ?? '');
      if (context?.userInfo) userStore.setUserInfo(context.userInfo as any);
      const accessCodes = await getAccessCodesApi();
      accessStore.setAccessCodes(accessCodes);
      await fetchUserInfo();
    } catch (error: any) {
      notification.error({
        content: error?.message ?? '租户切换失败',
        duration: 3000,
      });
      throw error;
    }
  }

  async function switchRole(roleId: number) {
    await switchCurrentRoleApi(roleId);
    const [userInfo, accessCodes] = await Promise.all([
      getUserInfoApi(),
      getAccessCodesApi(),
    ]);
    userStore.setUserInfo(userInfo);
    accessStore.setAccessCodes(accessCodes);
  }

  function $reset() {
    loginLoading.value = false;
  }

  return {
    $reset,
    authLogin,
    establishSession,
    fetchUserInfo,
    loginLoading,
    logout,
    refreshTenantInfo,
    switchRole,
    switchTenant,
  };
});
