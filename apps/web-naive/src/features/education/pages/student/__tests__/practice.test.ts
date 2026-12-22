import { flushPromises, mount } from '@vue/test-utils';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getCurrentStudent: vi.fn(),
  getPracticeQuestions: vi.fn(),
  getSubjectOptions: vi.fn(),
  getWrongPracticeQuestions: vi.fn(),
}));

const routeState = vi.hoisted(() => ({ name: 'EducationPractice' }));

vi.mock('#/features/education', () => ({
  ...api,
  EducationAdminQuestionPage: { template: '<div />' },
}));
vi.mock('#/adapter/naive', () => ({ message: { error: vi.fn() } }));
vi.mock('#/locales', () => ({ $t: (key: string) => key }));
vi.mock('@vben/common-ui', () => ({
  Page: { template: '<main><slot /></main>' },
}));
vi.mock('@vben/stores', () => ({
  useAccessStore: () => ({ accessCodes: [] }),
}));
vi.mock('vue-router', async () => {
  const { reactive } = await import('vue');
  const route = reactive(routeState);
  return {
    RouterView: { template: '<div>child-route</div>' },
    __route: route,
    useRoute: () => route,
    useRouter: () => ({ push: vi.fn() }),
  };
});

vi.mock('naive-ui', () => ({
  NButton: { template: '<button><slot /></button>' },
  NDataTable: {
    props: ['data'],
    template:
      '<div><div v-for="row in data" :key="row.id">{{ row.title }} 连续答对 {{ row.correctTimes }}</div></div>',
  },
  NPagination: { template: '<div />' },
  NSelect: { template: '<div />' },
  NSpace: { template: '<div><slot /></div>' },
  NTabPane: { template: '<section><slot /></section>' },
  NTabs: {
    emits: ['update:value'],
    template:
      '<div><button class="wrong-tab" @click="$emit(\'update:value\', \'wrong\')">我的错题</button><slot /></div>',
  },
  NTag: { template: '<span><slot /></span>' },
}));

import * as routerMock from 'vue-router';

import PracticePage from '../practice.vue';

const route = (routerMock as unknown as { __route: { name: string } }).__route;

describe('student practice list refresh', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    route.name = 'EducationPractice';
    api.getSubjectOptions.mockResolvedValue([{ code: 'MATH', name: '数学' }]);
    api.getCurrentStudent.mockResolvedValue({ grade: 7 });
    api.getPracticeQuestions.mockResolvedValue([]);
  });

  it('reloads wrong-question stats when returning from a question instead of needing a page refresh', async () => {
    api.getWrongPracticeQuestions
      .mockResolvedValueOnce([
        {
          id: 1,
          questionId: 10,
          title: '一元一次方程',
          lastAnswer: 'A',
          correctTimes: 1,
        },
      ])
      // 提交答对后后端连续答对变为 2
      .mockResolvedValue([
        {
          id: 1,
          questionId: 10,
          title: '一元一次方程',
          lastAnswer: 'B',
          correctTimes: 2,
        },
      ]);

    const wrapper = mount(PracticePage);
    await flushPromises();
    expect(api.getPracticeQuestions).toHaveBeenCalledTimes(1);

    // 切到错题 tab，看到连续答对 1
    await wrapper.find('.wrong-tab').trigger('click');
    await flushPromises();
    expect(api.getWrongPracticeQuestions).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toContain('连续答对 1');

    // 进入题目子页（父页不卸载）再返回：应重新拉取，统计更新为 2
    route.name = 'EducationQuestionPractice';
    await flushPromises();
    route.name = 'EducationPractice';
    await flushPromises();

    expect(api.getWrongPracticeQuestions).toHaveBeenCalledTimes(2);
    expect(api.getPracticeQuestions).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain('连续答对 2');
    expect(wrapper.text()).not.toContain('连续答对 1');
    wrapper.unmount();
  });
});
