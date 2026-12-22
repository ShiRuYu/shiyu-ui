import { flushPromises, mount } from '@vue/test-utils';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  listTutorKnowledge: vi.fn(),
  teach: vi.fn(),
}));

vi.mock('#/features/education', () => api);
vi.mock('#/locales', () => ({ $t: (key: string) => key }));
vi.mock('#/shared/directives/accessible-combobox', () => ({
  accessibleCombobox: {},
}));
vi.mock('@vben/common-ui', () => ({
  Page: { template: '<main><slot /></main>' },
}));
vi.mock('../../TutorNavigation.vue', () => ({
  default: { template: '<nav />' },
}));
vi.mock('naive-ui', () => ({
  NButton: {
    props: ['disabled', 'loading'],
    emits: ['click'],
    template:
      '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  },
  NCard: { template: '<section><slot /></section>' },
  NSelect: {
    props: ['options', 'value'],
    emits: ['update:value'],
    template:
      '<button class="select-stub" @click="$emit(\'update:value\', options[0]?.value)">{{ value }}</button>',
  },
  NSpace: { template: '<div><slot /></div>' },
  NSpin: { template: '<div><slot /></div>' },
}));

import TeacherPage from '../index.vue';

describe('ai tutor teacher explanation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.listTutorKnowledge.mockResolvedValue([{ id: 1, name: '勾股定理' }]);
  });

  it('renders markdown bold in the explanation instead of raw **', async () => {
    api.teach.mockResolvedValue({
      content: '**重点**：直角三角形\n<script>alert(1)</script>',
    });

    const wrapper = mount(TeacherPage);
    await flushPromises();

    // 选知识点后开始讲解
    await wrapper.findAll('.select-stub')[0]?.trigger('click');
    const teachButton = wrapper
      .findAll('button')
      .find((button) => button.text() === 'ai-tutor.startTeach');
    expect(teachButton).toBeDefined();
    await teachButton?.trigger('click');
    await flushPromises();

    expect(api.teach).toHaveBeenCalledWith({
      knowledgeId: 1,
      style: 'textual',
    });
    expect(wrapper.html()).toContain('<strong>重点</strong>');
    expect(wrapper.text()).not.toContain('**');
    // 模型输出中的 HTML 仍被转义，不能注入
    expect(wrapper.html()).not.toContain('<script>');
    expect(wrapper.html()).toContain('&lt;script&gt;');
    wrapper.unmount();
  });
});
