import { describe, expect, it, vi } from 'vitest';

vi.mock('#/features/conversation', () => ({
  getModelOptions: vi.fn(async () => [
    { id: 1, isDefault: 'N', name: 'GPT-4o', value: 'gpt-4o' },
    {
      id: 2,
      isDefault: 'Y',
      name: 'DeepSeek-V3.2',
      value: 'deepseek-ai/DeepSeek-V3.2',
    },
  ]),
}));
vi.mock('#/features/model', () => ({
  getPlatformOptions: vi.fn(async () => [
    { code: 'OPENAI', id: 1, isDefault: 'N', name: 'OpenAI' },
    { code: 'SILICON_FLOW', id: 2, isDefault: 'Y', name: '硅基流动' },
  ]),
}));

import { useModelCatalog } from '../use-model-catalog';

describe('useModelCatalog', () => {
  it('selects the default platform and default model, not the first', async () => {
    const catalog = useModelCatalog();
    await catalog.loadPlatforms();
    expect(catalog.selectedPlatformId.value).toBe(2);
    expect(catalog.selectedModel.value).toBe('deepseek-ai/DeepSeek-V3.2');
  });
});
