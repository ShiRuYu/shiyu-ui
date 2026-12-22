import { mount } from '@vue/test-utils';
import { defineComponent, h, KeepAlive, nextTick, ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
}));

vi.mock('@vben/common-ui', () => ({
  Page: { template: '<div><slot /></div>' },
  useVbenModal: () => [
    { template: '<div />' },
    { open: vi.fn(), setData: () => ({ open: vi.fn() }) },
  ],
}));
vi.mock('@vben/icons', () => ({ Plus: { template: '<span />' } }));
vi.mock('naive-ui', () => ({
  NButton: { template: '<button><slot /></button>' },
}));
vi.mock('#/adapter/naive', () => ({
  dialog: { warning: vi.fn() },
  message: { loading: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));
vi.mock('#/adapter/vxe-table', () => ({
  useVbenVxeGrid: () => [
    { template: '<div><slot name="toolbar-tools" /></div>' },
    { query: mocks.query },
  ],
}));
vi.mock('#/composables/useDeleteConfirm', () => ({
  useDeleteConfirm: () => vi.fn(),
}));
vi.mock('#/features/iam/api', () => ({
  deleteUser: vi.fn(),
  getUserList: vi.fn(),
  resetUserPassword: vi.fn(),
}));
vi.mock('#/locales', () => ({ $t: (key: string) => key }));
vi.mock('./data', () => ({
  useColumns: () => [],
  useGridFormSchema: () => [],
}));
vi.mock('./modules/form.vue', () => ({
  default: { template: '<div />' },
}));
vi.mock('./modules/one-time-password-dialog.vue', () => ({
  default: {
    props: ['visible', 'password', 'title', 'username'],
    template: '<div />',
  },
}));
vi.mock('./modules/tenant-assignment.vue', () => ({
  default: { template: '<div />' },
}));

import UserPage from './index.vue';

describe('system user page keep-alive lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('re-queries when returning from another page instead of showing stale rows', async () => {
    const current = ref<'profile' | 'user'>('user');
    const Host = defineComponent({
      setup() {
        return () =>
          h(KeepAlive, null, {
            default: () =>
              current.value === 'user' ? h(UserPage) : h('div', '个人中心'),
          });
      },
    });
    const wrapper = mount(Host, {
      global: { directives: { access: {} } },
    });

    // 首次激活紧跟挂载，网格 autoLoad 已加载，不重复请求。
    expect(mocks.query).not.toHaveBeenCalled();

    current.value = 'profile';
    await nextTick();
    current.value = 'user';
    await nextTick();

    // keepAlive 切回不重跑挂载/init，必须主动重查，
    // 否则表格停在切走时状态（曾显示 0 条、刷新才恢复）。
    expect(mocks.query).toHaveBeenCalledTimes(1);

    current.value = 'profile';
    await nextTick();
    current.value = 'user';
    await nextTick();
    expect(mocks.query).toHaveBeenCalledTimes(2);

    wrapper.unmount();
  });
});
