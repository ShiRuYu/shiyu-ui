import { requestClient } from '#/shared/api/request';

export namespace SystemTenantApi {
  export interface SystemTenant {
    children?: SystemTenant[];
    id: number;
    parentId?: null | number;
    code: string;
    name: string;
    contactName?: string;
    contactPhone?: string;
    address?: string;
    domain?: string;
    intro?: string;
    /** 排序（后端 TenantRequest.order / TenantVO.order） */
    order?: number;
    /** 负责人（后端 TenantRequest.leader / TenantVO.leader） */
    leader?: string;
    /** 邮箱（后端 TenantRequest.email / TenantVO.email） */
    email?: string;
    /** 联系电话（后端 TenantVO.phone；TenantRequest 用 contactPhone） */
    phone?: string;
    remark?: string;
    /** 状态：VO 是 Integer，Request 是 String，读写两侧都可能出现 */
    status: number | string;
    adminPassword?: string;
    adminRoleCode?: string;
    adminRoleName?: string;
    adminUsername?: string;
    authCodeIds?: number[];
    menuIds?: number[];
    createTime?: string;
    updateTime?: string;
  }

  /** 租户列表客户端过滤条件（租户页是整树加载后前端过滤） */
  export interface TenantListFilter {
    code?: string;
    name?: string;
    status?: string;
  }
}

function buildTenantTree(list: SystemTenantApi.SystemTenant[]) {
  const nodes = new Map<number, SystemTenantApi.SystemTenant>();
  const roots: SystemTenantApi.SystemTenant[] = [];

  for (const item of list) {
    nodes.set(item.id, { ...item, children: [] });
  }
  for (const node of nodes.values()) {
    const parent =
      node.parentId === null || node.parentId === undefined
        ? undefined
        : nodes.get(node.parentId);
    if (parent) {
      parent.children?.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

function filterTenantTree(
  nodes: SystemTenantApi.SystemTenant[],
  params?: SystemTenantApi.TenantListFilter,
): SystemTenantApi.SystemTenant[] {
  const name = String(params?.name ?? '')
    .trim()
    .toLowerCase();
  const code = String(params?.code ?? '')
    .trim()
    .toLowerCase();
  const status = String(params?.status ?? '').trim();
  if (!name && !code && !status) return nodes;

  return nodes.flatMap((node) => {
    const children = filterTenantTree(node.children ?? [], params);
    const matches =
      (!name || node.name.toLowerCase().includes(name)) &&
      (!code || node.code.toLowerCase().includes(code)) &&
      (!status || String(node.status) === status);
    return matches || children.length > 0 ? [{ ...node, children }] : [];
  });
}

function countTenantTree(nodes: SystemTenantApi.SystemTenant[]): number {
  return nodes.reduce(
    (total, node) => total + 1 + countTenantTree(node.children ?? []),
    0,
  );
}

async function getTenantList(params?: SystemTenantApi.TenantListFilter) {
  const data = await requestClient.get<SystemTenantApi.SystemTenant[]>(
    '/api/iam/tenants/tree',
  );
  const list = Array.isArray(data) ? data : [];
  const filtered = filterTenantTree(buildTenantTree(list), params);
  return {
    items: filtered,
    total: countTenantTree(filtered),
  };
}

async function createTenant(
  data: Omit<SystemTenantApi.SystemTenant, 'createTime' | 'id' | 'updateTime'>,
) {
  return requestClient.post('/api/iam/tenants', data);
}

async function updateTenant(
  id: number,
  data: Omit<SystemTenantApi.SystemTenant, 'createTime' | 'id' | 'updateTime'>,
) {
  return requestClient.put(`/api/iam/tenants/${id}`, data);
}

async function deleteTenant(id: number) {
  return requestClient.delete(`/api/iam/tenants/${id}`);
}

/** 获取租户选项（构建为树形结构，供 ApiTreeSelect 使用） */
async function getTenantTreeOptions() {
  return getTenantList();
}

export {
  createTenant,
  deleteTenant,
  getTenantList,
  getTenantTreeOptions,
  updateTenant,
};
