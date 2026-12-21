import { describe, expect, it } from 'vitest';

import { applyDeleteMethodOverride } from '../method-override';

describe('applyDeleteMethodOverride', () => {
  it('rewrites DELETE to POST with override header', () => {
    const config = { headers: {} as Record<string, unknown>, method: 'delete' };
    applyDeleteMethodOverride(config);
    expect(config.method).toBe('post');
    expect(config.headers['X-HTTP-Method-Override']).toBe('DELETE');
  });

  it('leaves other methods untouched', () => {
    const config = { headers: {} as Record<string, unknown>, method: 'put' };
    applyDeleteMethodOverride(config);
    expect(config.method).toBe('put');
    expect(config.headers).toEqual({});
  });
});
