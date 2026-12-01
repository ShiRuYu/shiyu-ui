import { beforeEach, describe, expect, it, vi } from 'vitest';

const accessStoreMock = vi.hoisted(() => ({
  accessToken: null as null | string,
}));
const requestMock = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
  upload: vi.fn(),
  download: vi.fn(),
}));
vi.mock('@vben/stores', () => ({
  useAccessStore: () => accessStoreMock,
}));
vi.mock('#/shared/api/request', () => ({
  baseRequestClient: requestMock,
  requestClient: requestMock,
}));

import { getTimezone, setTimezone } from '../common/timezone';
import {
  getAccessCodesApi,
  getAllMenusApi,
  getTimezoneOptions,
  getUserInfoApi,
  getUserTenantsApi,
  loginApi,
  logoutApi,
  switchCurrentRoleApi,
  switchTenantApi,
} from '../index';
import {
  createAuthCode,
  deleteAuthCode,
  getAuthCodeOptions,
  getAuthCodePage,
  getRoleAuthCodes,
  replaceRoleAuthCodes,
  updateAuthCode,
} from '../system/auth-code';
import {
  batchDeleteDict,
  createDict,
  deleteDict,
  getDictByType,
  getDictPage,
  updateDict,
} from '../system/dict';
import {
  createMenu,
  deleteMenu,
  getMenuChildren,
  getMenuList,
  getMenuListForGrid,
  getMenuRoots,
  isMenuNameExists,
  isMenuPathExists,
  updateMenu,
} from '../system/menu';
import {
  assignRoleUsers,
  createRole,
  deleteRole,
  getAllRoles,
  getRoleDetail,
  getRoleList,
  removeRoleUsers,
  replaceRoleMenus,
  updateRole,
} from '../system/role';
import {
  createTenant,
  deleteTenant,
  getTenantList,
  getTenantTreeOptions,
  updateTenant,
} from '../system/tenant';
import {
  deleteFile,
  downloadFile,
  getFileList,
  getFileStorageConfig,
  uploadFile,
} from '../system/upload';
import {
  changePassword,
  createUser,
  deleteUser,
  getRolesForUserForm,
  getUserList,
  getUserOptions,
  getUserTenantAssignments,
  replaceUserTenantAssignments,
  resetUserPassword,
  updateUser,
} from '../system/user';

/**
 * 按 shared/api/request.ts 请求拦截器的规则复刻 page → pageNum 改写，
 * 断言以服务端实际收到的参数形状为准：各 API 只传 page/pageSize，
 * 改写由拦截器统一做（P2-13）。拦截器本身在 security 块的 request.ts 里，
 * 这里不断言拦截器实现本身，只保证 API 发出的形状经该改写后等于期望值。
 */
function serverParams(call: unknown[]): Record<string, any> {
  const args = call as Array<{ params?: Record<string, any> }>;
  const config = args[2] ?? args[1];
  const params = { ...(config?.params ?? {}) };
  if ('page' in params && !('pageNum' in params)) {
    const page = params.page;
    params.pageNum =
      typeof page === 'number' ? page : page?.currentPage || 1;
    delete params.page;
  }
  if (params.pageNum && typeof params.pageNum === 'object') {
    params.pageNum = params.pageNum.currentPage || 1;
  }
  return params;
}

function findCall(spy: { mock: { calls: unknown[][] } }, url: string) {
  const call = spy.mock.calls.find((args) => args[0] === url);
  expect(call).toBeDefined();
  return call as unknown[];
}

describe('iAM feature transport facades', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    accessStoreMock.accessToken = 'current-token';
    requestMock.get.mockResolvedValue({});
    requestMock.post.mockResolvedValue({});
  });

  it('rewrites page to pageNum the way the request interceptor does', () => {
    expect(
      serverParams([
        '/api/iam/roles',
        { params: { page: 2, pageSize: 20 } },
      ]),
    ).toEqual({ pageNum: 2, pageSize: 20 });
    // 已有 pageNum 时不改写 page
    expect(
      serverParams([
        '/api/iam/roles',
        { params: { page: 2, pageNum: 5 } },
      ]),
    ).toEqual({ page: 2, pageNum: 5 });
    // 对象形式的 pageNum 取 currentPage
    expect(
      serverParams([
        '/api/iam/roles',
        { params: { pageNum: { currentPage: 3 } } },
      ]),
    ).toEqual({ pageNum: 3 });
  });

  it('keeps authentication and menu requests on IAM endpoints', async () => {
    await loginApi({ username: 'ada', password: 'secret' });
    await switchTenantApi(7);
    await getUserInfoApi();
    await getAllMenusApi();
    await getTimezoneOptions();

    expect(requestMock.post).toHaveBeenNthCalledWith(1, '/api/iam/auth/login', {
      username: 'ada',
      password: 'secret',
    });
    expect(requestMock.post).toHaveBeenNthCalledWith(
      2,
      '/api/iam/auth/switch-tenant',
      { tenantId: 7 },
    );
    expect(requestMock.get).toHaveBeenNthCalledWith(1, '/api/iam/users/detail');
    expect(requestMock.get).toHaveBeenNthCalledWith(2, '/api/iam/menus/all');
    expect(requestMock.get).toHaveBeenNthCalledWith(
      3,
      '/api/iam/timezone/options',
    );
  });

  it('uses canonical REST collection and item routes for IAM CRUD resources', async () => {
    await getUserList({ page: 2, pageSize: 20, username: 'ada' });
    await createUser({ username: 'ada', status: '1', tenantId: 1 });
    await updateUser(11, { username: 'ada', status: '1', tenantId: 1 });
    await deleteUser(11);

    await getRoleList({ page: 2, pageSize: 20 });
    await createRole({
      code: 'admin',
      name: 'admin',
      status: '1',
      tenantId: 1,
    });
    await getRoleDetail(12, 1);
    await updateRole(12, {
      code: 'admin',
      name: 'admin',
      status: '1',
      tenantId: 1,
    });
    await deleteRole(12);

    await createMenu({
      name: 'Dashboard',
      path: '/dashboard',
      status: '1',
      type: 'menu',
    });
    await updateMenu(13, {
      name: 'Dashboard',
      path: '/dashboard',
      status: '1',
      type: 'menu',
    });
    await deleteMenu(13);

    await getDictPage({ page: 2, pageSize: 20 });
    await createDict({
      dictLabel: 'Enabled',
      dictType: 'status',
      dictValue: '1',
      status: '1',
    });
    await updateDict(14, { dictLabel: 'Enabled' });
    await deleteDict(14);

    await getAuthCodePage({ page: 2, pageSize: 20 });
    await createAuthCode({ code: 'system:read', name: 'Read' });
    await updateAuthCode(15, { name: 'Read' });
    await deleteAuthCode(15);

    expect(
      serverParams(findCall(requestMock.get, '/api/iam/users')),
    ).toEqual({ pageNum: 2, pageSize: 20, username: 'ada' });
    expect(requestMock.post).toHaveBeenCalledWith('/api/iam/users', {
      username: 'ada',
      status: '1',
      tenantId: 1,
    });
    expect(requestMock.put).toHaveBeenCalledWith('/api/iam/users/11', {
      username: 'ada',
      status: '1',
      tenantId: 1,
    });
    expect(requestMock.delete).toHaveBeenCalledWith('/api/iam/users/11');

    expect(
      serverParams(findCall(requestMock.get, '/api/iam/roles')),
    ).toEqual({ pageNum: 2, pageSize: 20 });
    expect(requestMock.post).toHaveBeenCalledWith('/api/iam/roles', {
      code: 'admin',
      name: 'admin',
      status: '1',
      tenantId: 1,
    });
    expect(requestMock.get).toHaveBeenCalledWith('/api/iam/roles/12', {
      params: { tenantId: 1 },
    });
    expect(requestMock.put).toHaveBeenCalledWith('/api/iam/roles/12', {
      code: 'admin',
      name: 'admin',
      status: '1',
      tenantId: 1,
    });
    expect(requestMock.delete).toHaveBeenCalledWith('/api/iam/roles/12');

    // toMenuRequest：name 以菜单名称为准，status 转字符串，meta 不进提交。
    expect(requestMock.post).toHaveBeenCalledWith('/api/iam/menus', {
      name: 'Dashboard',
      path: '/dashboard',
      status: '1',
      type: 'MENU',
      meta: undefined,
    });
    expect(requestMock.put).toHaveBeenCalledWith('/api/iam/menus/13', {
      name: 'Dashboard',
      path: '/dashboard',
      status: '1',
      type: 'MENU',
      meta: undefined,
    });
    expect(requestMock.delete).toHaveBeenCalledWith('/api/iam/menus/13');

    expect(
      serverParams(findCall(requestMock.get, '/api/iam/dicts')),
    ).toEqual({ pageNum: 2, pageSize: 20 });
    expect(requestMock.post).toHaveBeenCalledWith('/api/iam/dicts', {
      dictLabel: 'Enabled',
      dictType: 'status',
      dictValue: '1',
      status: '1',
    });
    expect(requestMock.put).toHaveBeenCalledWith('/api/iam/dicts/14', {
      dictLabel: 'Enabled',
    });
    expect(requestMock.delete).toHaveBeenCalledWith('/api/iam/dicts/14');

    expect(
      serverParams(findCall(requestMock.get, '/api/iam/auth-codes')),
    ).toEqual({ pageNum: 2, pageSize: 20 });
    expect(requestMock.post).toHaveBeenCalledWith('/api/iam/auth-codes', {
      code: 'system:read',
      name: 'Read',
    });
    expect(requestMock.put).toHaveBeenCalledWith('/api/iam/auth-codes/15', {
      name: 'Read',
    });
    expect(requestMock.delete).toHaveBeenCalledWith('/api/iam/auth-codes/15');
  });

  it('covers IAM administration facades and their normalization branches', async () => {
    requestMock.get.mockImplementation(async (url: string) => {
      if (url.endsWith('/menus/list'))
        return [
          {
            id: '1',
            name: 'Root',
            path: '/',
            type: 'MENU',
            status: 1,
            children: [
              { id: 2, name: 'Child', path: '/c', type: 'menu', status: 1 },
            ],
          },
        ];
      if (url.endsWith('/tenants/tree'))
        return [
          { id: 1, parentId: null, code: 'root', name: 'Root', status: 1 },
          { id: 2, parentId: 1, code: 'child', name: 'Child', status: '1' },
        ];
      return [];
    });
    requestMock.upload.mockResolvedValue({ key: 'k', name: 'a.txt' });
    requestMock.download.mockResolvedValue(new Blob(['data']));
    await logoutApi();
    expect(requestMock.post).toHaveBeenCalledWith(
      '/api/iam/auth/logout',
      {},
      {
        headers: { Authorization: 'Bearer current-token' },
        withCredentials: true,
      },
    );
    await getAccessCodesApi();
    await switchCurrentRoleApi(2);
    await getUserTenantsApi();
    await getTimezone();
    await setTimezone('Asia/Shanghai');
    await getAuthCodePage({ page: 1 });
    await createAuthCode({ code: 'x', name: 'X' });
    await updateAuthCode(1, { name: 'Y' });
    await deleteAuthCode(1);
    await getRoleAuthCodes(2, 3);
    await getAuthCodeOptions();
    await replaceRoleAuthCodes(2, 3, ['x']);
    await getDictPage({ page: 2, pageSize: 5 });
    await getDictPage();
    await getDictByType('gender');
    await createDict({
      dictLabel: 'A',
      dictType: 'x',
      dictValue: '1',
      status: '1',
    });
    await updateDict(1, { remark: 'r' });
    await deleteDict(1);
    await batchDeleteDict([1, 2]);
    await getMenuRoots();
    await getMenuChildren(1);
    const menus = await getMenuList();
    expect(menus[0]?.children?.[0]?.id).toBe(2);
    await getMenuListForGrid();
    const filteredGrid = await getMenuListForGrid({ name: 'child' });
    // 过滤后 total 按过滤后的树计数（父级因含命中子级而保留，共 2 个节点）。
    expect(filteredGrid.total).toBe(2);
    const emptyGrid = await getMenuListForGrid({ name: 'missing' });
    expect(emptyGrid.total).toBe(0);
    expect(emptyGrid.items).toEqual([]);
    await getMenuListForGrid({ code: 'root', type: 'menu' });
    requestMock.get.mockResolvedValueOnce({ invalid: true });
    await getMenuList();
    await createMenu({
      name: 'N',
      path: '/n',
      status: '1',
      type: 'menu',
    });
    await updateMenu(1, {
      name: 'N',
      path: '/n',
      status: '1',
      type: 'menu',
    });
    await deleteMenu(1);
    await isMenuNameExists('Dashboard');
    await isMenuPathExists('/dashboard', 13);
    expect(requestMock.get).toHaveBeenCalledWith(
      '/api/iam/menus/name-exists',
      { params: { id: undefined, name: 'Dashboard' } },
    );
    expect(requestMock.get).toHaveBeenCalledWith(
      '/api/iam/menus/path-exists',
      { params: { id: 13, path: '/dashboard' } },
    );
    await getRoleList({});
    await getAllRoles('1', 2);
    await createRole({ code: 'R', name: 'R', status: '1', tenantId: 1 });
    await updateRole(1, { code: 'R', name: 'R', status: '1', tenantId: 1 });
    await replaceRoleMenus(1, 2, [3]);
    await assignRoleUsers(1, 2, [4, 5]);
    await removeRoleUsers(1, 2, [4]);
    expect(requestMock.post).toHaveBeenCalledWith(
      '/api/iam/roles/users/add',
      { tenantId: 2, userIds: [4, 5] },
      { params: { id: 1 } },
    );
    expect(requestMock.post).toHaveBeenCalledWith(
      '/api/iam/roles/users/remove',
      { tenantId: 2, userIds: [4] },
      { params: { id: 1 } },
    );
    await deleteRole(1);
    await getRoleDetail(1, 2);
    const tenantResult = await getTenantList({ name: 'child' });
    expect(requestMock.get).toHaveBeenCalledWith('/api/iam/tenants/tree');
    expect(tenantResult.total).toBe(2);
    const rootOnlyTenants = await getTenantList({
      code: 'root',
      status: '1',
    });
    // 只有根租户命中 code 过滤，过滤后 total 为 1。
    expect(rootOnlyTenants.total).toBe(1);
    await getTenantTreeOptions();
    await createTenant({ parentId: null, code: 'n', name: 'N', status: '1' });
    await updateTenant(1, {
      parentId: null,
      code: 'n',
      name: 'N',
      status: '1',
    });
    await deleteTenant(1);
    requestMock.get.mockResolvedValueOnce([
      { id: 2, username: 'bob', nickName: 'Bob' },
    ]);
    await getUserList({});
    await getUserList({ page: 2, pageSize: 20 });
    await getRolesForUserForm(1);
    await createUser({ username: 'u', status: '1', tenantId: 1 });
    await updateUser(1, { username: 'u', status: '1', tenantId: 1 });
    await deleteUser(1);
    // 密码用符合后端强度规则的值（≥8 位且含字母和数字），不再用 'new'/'old'。
    requestMock.post.mockResolvedValueOnce({ password: 'ResetPass123' });
    const reset = await resetUserPassword(1, '');
    expect(reset?.password).toBe('ResetPass123');
    requestMock.post.mockResolvedValueOnce({
      id: 9,
      plainPassword: 'TempPass123',
    });
    const created = await createUser({
      username: 'v',
      status: '1',
      tenantId: 1,
    });
    expect(created?.plainPassword).toBe('TempPass123');
    await changePassword(1, 'OldPass123', 'NewPass123');
    requestMock.get.mockResolvedValueOnce([]);
    await getUserOptions();
    await getUserTenantAssignments(1);
    await replaceUserTenantAssignments(1, [{ tenantId: 1, roleId: 2 }]);
    const file = new File(['x'], 'a.txt', { type: 'text/plain' });
    const progress: number[] = [];
    await getFileStorageConfig();
    await getFileList();
    await uploadFile({
      file,
      onProgress: (p) => progress.push(p.percent),
      onSuccess: vi.fn(),
    });
    requestMock.upload.mockRejectedValueOnce('network');
    await expect(uploadFile({ file, onError: vi.fn() })).rejects.toThrow(
      'network',
    );
    requestMock.upload.mockRejectedValueOnce(new Error('boom'));
    await expect(uploadFile({ file })).rejects.toThrow('boom');
    await downloadFile({ key: 'k', name: 'a.txt' } as any);
    await deleteFile('k');
    expect(progress).toEqual([0, 100]);
  });
});
