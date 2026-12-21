import { describe, expect, it, vi } from 'vitest';

vi.mock('#/shared/api/request', () => ({ requestClient: { get: vi.fn() } }));

import { mapUserDetailToUserInfo } from '../user';

describe('mapUserDetailToUserInfo', () => {
  it('keeps role objects in roleOptions for the role switcher', () => {
    const info = mapUserDetailToUserInfo({
      id: 1,
      roles: [
        { code: 'super', id: 1, name: '超级管理员' },
        { code: 'admin', id: 2, name: '管理员' },
      ],
      status: '1',
      username: 'admin',
    }) as any;
    expect(info.roles).toEqual(['super', 'admin']);
    expect(info.roleOptions).toEqual([
      { code: 'super', id: 1, name: '超级管理员' },
      { code: 'admin', id: 2, name: '管理员' },
    ]);
  });
});
