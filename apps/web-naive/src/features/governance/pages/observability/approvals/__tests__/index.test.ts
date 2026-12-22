import { nextTick } from 'vue';

import { flushPromises, mount } from '@vue/test-utils';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  approveAndResumeTool: vi.fn(),
  confirmClaimedToolNotExecuted: vi.fn(),
  confirmClaimedToolSuccess: vi.fn(),
  listRuntimeApprovals: vi.fn(),
  rejectAndCancelTool: vi.fn(),
}));

vi.mock('#/features/agent', () => api);
vi.mock('naive-ui', () => {
  const slot = { template: '<div><slot /></div>' };
  return {
    NAlert: slot,
    NButton: slot,
    NEmpty: {
      props: ['description'],
      template: '<div>{{ description }}</div>',
    },
    NList: slot,
    NListItem: slot,
    NPopconfirm: { template: '<div><slot name="trigger" /><slot /></div>' },
    NSelect: slot,
    NSpace: slot,
    NSpin: { template: '<div class="spin-stub" />' },
    NTag: slot,
  };
});
vi.mock('#/shared', () => ({
  PlatformWorkspaceShell: { template: '<main><slot /></main>' },
}));

import ApprovalsPage from '../index.vue';

const slotStub = { template: '<div><slot /></div>' };

describe('tool approval review details', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows the redacted action arguments before approval', async () => {
    api.listRuntimeApprovals.mockResolvedValue([
      {
        id: 'approval-1',
        runId: 'run-1',
        toolName: 'filesystem.write',
        status: 'PENDING',
        argumentsRedacted: JSON.stringify({
          summary: JSON.stringify({
            path: '/tmp/file.txt',
            apiKey: '[redacted]',
          }),
          argumentsSha256: 'hash',
        }),
      },
    ]);

    const wrapper = mount(ApprovalsPage, {
      global: {
        stubs: {
          NAlert: slotStub,
          NButton: slotStub,
          NEmpty: slotStub,
          NList: slotStub,
          NListItem: slotStub,
          NPopconfirm: slotStub,
          NSpace: slotStub,
          NTag: slotStub,
        },
      },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('/tmp/file.txt');
    expect(wrapper.text()).toContain('[redacted]');
    wrapper.unmount();
  });

  it('stops the loading spinner and shows a zero pending count when there is nothing to approve', async () => {
    let resolveList: (value: unknown[]) => void = () => {};
    api.listRuntimeApprovals.mockReturnValue(
      new Promise((resolve) => {
        resolveList = resolve;
      }),
    );

    const wrapper = mount(ApprovalsPage);
    await nextTick();

    // 请求未返回时才转圈，且不闪现空状态。
    expect(wrapper.find('.spin-stub').exists()).toBe(true);
    expect(wrapper.text()).not.toContain('暂无待审批工具调用');

    resolveList([]);
    await flushPromises();

    // 无待审批数据：停转、计数为 0、显示空状态。
    expect(wrapper.find('.spin-stub').exists()).toBe(false);
    expect(wrapper.text()).toContain('待处理：0');
    expect(wrapper.text()).toContain('暂无待审批工具调用');
    wrapper.unmount();
  });
});
