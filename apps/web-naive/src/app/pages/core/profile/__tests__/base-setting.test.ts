import { flushPromises, mount } from '@vue/test-utils';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getTimezone: vi.fn(),
  getTimezoneOptions: vi.fn(),
  getUserDetailApi: vi.fn(),
  messageError: vi.fn(),
  refreshTenantInfo: vi.fn(),
  setUserInfo: vi.fn(),
  setValues: vi.fn(),
}));

vi.mock('@vben/common-ui', () => ({
  ProfileBaseSetting: {
    setup(_props: unknown, { expose }: any) {
      expose({ getFormApi: () => ({ setValues: mocks.setValues }) });
      return () => null;
    },
  },
}));
vi.mock('@vben/stores', () => ({
  useAccessStore: () => ({
    setAccessMenus: vi.fn(),
    setAccessRoutes: vi.fn(),
    setIsAccessChecked: vi.fn(),
  }),
  useUserStore: () => ({
    currentTenantId: 1,
    setUserInfo: mocks.setUserInfo,
    tenants: [],
    userInfo: null,
  }),
}));
vi.mock('@vben/utils', () => ({ parseExtInfo: () => ({}) }));
vi.mock('#/adapter/naive', () => ({
  message: { error: mocks.messageError, success: vi.fn() },
}));
vi.mock('#/features/iam', () => ({
  getTimezone: mocks.getTimezone,
  getTimezoneOptions: mocks.getTimezoneOptions,
  getUserDetailApi: mocks.getUserDetailApi,
  getUserInfoApi: vi.fn(),
  setTimezone: vi.fn(),
  updateUser: vi.fn(),
}));
vi.mock('#/router', () => ({ resetRoutes: vi.fn() }));
vi.mock('#/store', () => ({
  useAuthStore: () => ({
    refreshTenantInfo: mocks.refreshTenantInfo,
    switchRole: vi.fn(),
    switchTenant: vi.fn(),
  }),
}));
vi.mock('vue-router', () => ({ useRouter: () => ({ replace: vi.fn() }) }));

import BaseSetting from '../base-setting.vue';

const detail = {
  email: 'a@example.com',
  nickName: '管理员',
  roles: [],
  username: 'admin',
};

describe('profile base setting lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getTimezone.mockResolvedValue('');
    mocks.getTimezoneOptions.mockResolvedValue([]);
    mocks.refreshTenantInfo.mockResolvedValue(undefined);
  });

  it('fills the form when the detail request resolves while mounted', async () => {
    mocks.getUserDetailApi.mockResolvedValue(detail);

    const wrapper = mount(BaseSetting);
    await flushPromises();

    expect(mocks.setValues).toHaveBeenCalledWith({
      email: detail.email,
      nickName: detail.nickName,
      username: detail.username,
    });
    expect(mocks.messageError).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('does not throw getFormApi on null when leaving before the request resolves', async () => {
    // 个人中心未开 keepAlive：切到用户管理即卸载、模板 ref 置 null，
    // 请求随后返回时旧代码抛错并把错误弹到用户管理页上。
    let resolve!: (value: typeof detail) => void;
    mocks.getUserDetailApi.mockReturnValue(
      new Promise<typeof detail>((done) => {
        resolve = done;
      }),
    );

    const wrapper = mount(BaseSetting);
    wrapper.unmount();
    resolve(detail);
    await flushPromises();

    expect(mocks.messageError).not.toHaveBeenCalled();
    expect(mocks.setValues).not.toHaveBeenCalled();
  });

  it('does not toast a late failure after unmount', async () => {
    let reject!: (error: Error) => void;
    mocks.getUserDetailApi.mockReturnValue(
      new Promise<typeof detail>((_done, fail) => {
        reject = fail;
      }),
    );

    const wrapper = mount(BaseSetting);
    wrapper.unmount();
    reject(new Error('network down'));
    await flushPromises();

    expect(mocks.messageError).not.toHaveBeenCalled();
  });
});
