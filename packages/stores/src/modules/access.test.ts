import { createPinia, setActivePinia } from 'pinia';
import { createApp } from 'vue';
import { createPersistedState } from 'pinia-plugin-persistedstate';
import { beforeEach, describe, expect, it } from 'vitest';

import { useAccessStore } from './access';

describe('useAccessStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('updates accessMenus state', () => {
    const store = useAccessStore();
    expect(store.accessMenus).toEqual([]);
    store.setAccessMenus([{ name: 'Workbench', path: '/workbench' }]);
    expect(store.accessMenus).toEqual([
      { name: 'Workbench', path: '/workbench' },
    ]);
  });

  it('updates accessToken state correctly', () => {
    const store = useAccessStore();
    expect(store.accessToken).toBeNull(); // 初始状态
    store.setAccessToken('abc123');
    expect(store.accessToken).toBe('abc123');
  });

  it('returns the correct accessToken', () => {
    const store = useAccessStore();
    store.setAccessToken('xyz789');
    expect(store.accessToken).toBe('xyz789');
  });

  // 测试设置空的访问菜单列表
  it('handles empty accessMenus correctly', () => {
    const store = useAccessStore();
    store.setAccessMenus([]);
    expect(store.accessMenus).toEqual([]);
  });

  it('persists accessToken to sessionStorage only, not localStorage', async () => {
    localStorage.clear();
    sessionStorage.clear();
    const pinia = createPinia();
    pinia.use(
      createPersistedState({
        key: (storeKey) => `test-${storeKey}`,
        storage: localStorage,
      }),
    );
    createApp({}).use(pinia);
    setActivePinia(pinia);
    const store = useAccessStore();
    store.setAccessToken('session-only-token');
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(sessionStorage.getItem('test-core-access')).toContain(
      'session-only-token',
    );
    expect(localStorage.getItem('test-core-access')).toBeNull();

    // 同标签刷新：新 pinia 从 sessionStorage 恢复登录
    const pinia2 = createPinia();
    pinia2.use(
      createPersistedState({
        key: (storeKey) => `test-${storeKey}`,
        storage: localStorage,
      }),
    );
    createApp({}).use(pinia2);
    setActivePinia(pinia2);
    expect(useAccessStore().accessToken).toBe('session-only-token');
  });

  // 测试设置空的访问路由列表
  it('handles empty accessRoutes correctly', () => {
    const store = useAccessStore();
    store.setAccessRoutes([]);
    expect(store.accessRoutes).toEqual([]);
  });
});
