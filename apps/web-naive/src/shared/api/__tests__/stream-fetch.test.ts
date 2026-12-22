import { beforeEach, describe, expect, it, vi } from 'vitest';

const setAccessToken = vi.hoisted(() => vi.fn());
const logout = vi.hoisted(() => vi.fn(async () => {}));

vi.mock('@vben/stores', () => ({
  useAccessStore: () => ({ accessToken: 'tok-1', setAccessToken }),
}));
vi.mock('#/store', () => ({ useAuthStore: () => ({ logout }) }));
vi.mock('../request', () => ({
  requestClient: { getBaseUrl: () => 'https://api.example.test' },
}));

import { apiFetch } from '../stream-fetch';

describe('apiFetch', () => {
  beforeEach(() => vi.clearAllMocks());

  it('prefixes baseURL and adds Authorization', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('ok'));
    await apiFetch('/api/agent/runs/1/cancel', { method: 'POST' });
    const [url, init] = vi.mocked(fetch).mock.calls[0] as any[];
    expect(url).toBe('https://api.example.test/api/agent/runs/1/cancel');
    expect(new Headers(init.headers).get('Authorization')).toBe(
      'Bearer tok-1',
    );
  });

  it('clears token and logs out on 401', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('', { status: 401 }),
    );
    const response = await apiFetch('/api/x');
    expect(response.status).toBe(401);
    expect(setAccessToken).toHaveBeenCalledWith(null);
    expect(logout).toHaveBeenCalledWith(true, false);
  });
});
