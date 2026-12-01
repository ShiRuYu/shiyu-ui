import { beforeEach, describe, expect, it, vi } from 'vitest';

const requestMock = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/shared/api/request', () => ({ requestClient: requestMock }));

import {
  listPlugins,
  rescanPlugins,
  startPlugin,
  stopPlugin,
  uninstallPlugin,
} from '../plugins';

describe('tooling plugin facade', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lists plugins through the tooling domain endpoint', async () => {
    // 后端 PluginInfoVO 真实形状：state，不是 signed / status。
    requestMock.get.mockResolvedValue([
      {
        id: 'demo',
        name: 'Demo',
        version: '1.0.0',
        description: 'demo plugin',
        state: 'ACTIVE',
        loadedAt: '1793000000000',
      },
    ]);
    await expect(listPlugins()).resolves.toEqual([
      {
        id: 'demo',
        name: 'Demo',
        version: '1.0.0',
        description: 'demo plugin',
        state: 'ACTIVE',
        loadedAt: '1793000000000',
      },
    ]);
    expect(requestMock.get).toHaveBeenCalledWith('/api/tooling/plugins');
  });

  it('drives plugin lifecycle through query-param endpoints', async () => {
    requestMock.post.mockResolvedValue({});
    await startPlugin('demo');
    await stopPlugin('demo');
    await uninstallPlugin('demo');
    await rescanPlugins();

    expect(requestMock.post).toHaveBeenNthCalledWith(
      1,
      '/api/tooling/plugins/start',
      null,
      { params: { pluginId: 'demo' } },
    );
    expect(requestMock.post).toHaveBeenNthCalledWith(
      2,
      '/api/tooling/plugins/stop',
      null,
      { params: { pluginId: 'demo' } },
    );
    expect(requestMock.post).toHaveBeenNthCalledWith(
      3,
      '/api/tooling/plugins/uninstall',
      null,
      { params: { pluginId: 'demo' } },
    );
    expect(requestMock.post).toHaveBeenNthCalledWith(
      4,
      '/api/tooling/plugins/scan',
    );
  });
});
