import type { Recordable } from '@vben/types';

import { requestClient } from '#/shared/api/request';

export namespace SystemMenuApi {
  /** 菜单类型集合 */
  export const MenuTypes = ['catalog', 'menu', 'embedded', 'link'] as const;
  /** 系统菜单 */
  export interface SystemMenu {
    /** 菜单编码 */
    code?: string;
    /** 子级 */
    children?: SystemMenu[];
    /** 组件 */
    component?: string;
    /** 描述 */
    description?: string;
    /** 菜单ID */
    id: number;
    /** 布局 */
    layout?: string;
    /** 请求方法 */
    method?: string;
    /**
     * 菜单元数据（仅前端展示用，由 normalize 从后端字段派生，
     * 后端 MenuVO/MenuRequest 没有 meta 字段，不参与提交）。
     * title 恒等于 name，icon/keepAlive/order 对应后端同名字段。
     */
    meta?: {
      /** 菜单图标 */
      icon?: string;
      /** 是否缓存页面 */
      keepAlive?: boolean;
      /** 菜单排序 */
      order?: number;
      /** 菜单标题（恒等于 name） */
      title?: string;
    };
    /** 菜单名称 */
    name: string;
    /** 排序 */
    order?: number;
    /** 路由路径 */
    path: string;
    /** 父级ID */
    pid?: number;
    /** 重定向 */
    redirect?: string;
    /** 是否显示 */
    show?: boolean;
    /** 菜单状态：VO 是 Integer，读取侧用 number */
    status: number;
    /** 菜单类型 */
    type: (typeof MenuTypes)[number];
  }

  /**
   * 菜单创建/更新入参（与后端 MenuRequest 对齐）：
   * status 入参是 String（'1'/'0'），name 以菜单名称为准，
   * meta 不进提交（toMenuRequest 会把它丢掉，表单也不再提供无法持久化的 meta 项）。
   */
  export type MenuCommand = Omit<
    SystemMenu,
    'children' | 'id' | 'status'
  > & {
    status?: string;
  };

  /** 菜单列表客户端过滤条件（菜单页是整树加载后前端过滤） */
  export interface MenuListFilter {
    code?: string;
    name?: string;
    type?: string;
  }
}

/**
 * 获取根节点菜单（懒加载初始加载）
 */
async function getMenuRoots() {
  return requestClient.get<Array<SystemMenuApi.SystemMenu>>(
    '/api/iam/menus/roots',
  );
}

/**
 * 获取指定父菜单的子菜单（懒加载展开）
 * @param parentId 父菜单 ID
 */
async function getMenuChildren(parentId: number) {
  return requestClient.get<Array<SystemMenuApi.SystemMenu>>(
    '/api/iam/menus/children',
    {
      params: { parentId },
    },
  );
}

/**
 * 获取菜单数据列表
 */
async function getMenuList() {
  const data = await requestClient.get<Array<Recordable<any>>>(
    '/api/iam/menus/list',
  );
  const normalize = (item: Recordable<any>): SystemMenuApi.SystemMenu => ({
    ...item,
    id: Number(item.id),
    name: String(item.name ?? ''),
    path: String(item.path ?? ''),
    status: Number(item.status ?? 0),
    type: String(
      item.type || 'MENU',
    ).toLowerCase() as SystemMenuApi.SystemMenu['type'],
    meta: {
      icon: item.icon,
      keepAlive: item.keepAlive,
      order: item.order,
      title: item.name,
    },
    children: Array.isArray(item.children)
      ? item.children.map((child) => normalize(child))
      : undefined,
  });
  return Array.isArray(data) ? data.map((item) => normalize(item)) : [];
}

/**
 * 获取菜单数据列表（包装为 vxe-table 格式）
 */
function filterMenuTree(
  nodes: SystemMenuApi.SystemMenu[],
  params?: SystemMenuApi.MenuListFilter,
): SystemMenuApi.SystemMenu[] {
  const name = String(params?.name ?? '')
    .trim()
    .toLowerCase();
  const code = String(params?.code ?? '')
    .trim()
    .toLowerCase();
  const type = String(params?.type ?? '')
    .trim()
    .toLowerCase();
  if (!name && !code && !type) return nodes;

  return nodes.flatMap((node) => {
    const children = filterMenuTree(node.children ?? [], params);
    const matches =
      (!name || node.name.toLowerCase().includes(name)) &&
      (!code ||
        String(node.code ?? '')
          .toLowerCase()
          .includes(code)) &&
      (!type || node.type === type);
    return matches || children.length > 0 ? [{ ...node, children }] : [];
  });
}

function countMenuTree(nodes: SystemMenuApi.SystemMenu[]): number {
  return nodes.reduce(
    (total, node) => total + 1 + countMenuTree(node.children ?? []),
    0,
  );
}

async function getMenuListForGrid(params?: SystemMenuApi.MenuListFilter) {
  const data = await getMenuList();
  const list = Array.isArray(data) ? data : [];
  const filtered = filterMenuTree(list, params);
  return {
    items: filtered,
    total: countMenuTree(filtered),
  };
}

/**
 * 创建菜单
 * @param data 菜单数据
 */
async function createMenu(data: SystemMenuApi.MenuCommand) {
  return requestClient.post('/api/iam/menus', toMenuRequest(data));
}

/**
 * 更新菜单
 *
 * @param id 菜单 ID
 * @param data 菜单数据
 */
async function updateMenu(id: number, data: SystemMenuApi.MenuCommand) {
  return requestClient.put(`/api/iam/menus/${id}`, toMenuRequest(data));
}

function toMenuRequest(data: Recordable<any>) {
  return {
    ...data,
    icon: data.meta?.icon ?? data.icon,
    keepAlive: data.meta?.keepAlive ?? data.keepAlive,
    // 名称只以 name 为准：meta.title 不进表单，由 normalize 从 name 派生，
    // 避免“只改名称不改标题时提交仍用旧标题”的静默覆盖。
    name: data.name,
    // 后端 MenuRequest.status 是 String
    status:
      data.status === undefined || data.status === null
        ? undefined
        : String(data.status),
    type: String(data.type || 'MENU').toUpperCase(),
    meta: undefined,
  };
}

/**
 * 校验菜单名称是否已存在（后端 GET /api/iam/menus/name-exists）
 * @param name 菜单名称
 * @param id 排除自身的菜单 ID（编辑时传）
 */
async function isMenuNameExists(name: string, id?: number) {
  return requestClient.get<boolean>('/api/iam/menus/name-exists', {
    params: { id, name },
  });
}

/**
 * 校验菜单路径是否已存在（后端 GET /api/iam/menus/path-exists）
 * @param path 路由路径
 * @param id 排除自身的菜单 ID（编辑时传）
 */
async function isMenuPathExists(path: string, id?: number) {
  return requestClient.get<boolean>('/api/iam/menus/path-exists', {
    params: { id, path },
  });
}

/**
 * 删除菜单
 * @param id 菜单 ID
 */
async function deleteMenu(id: number) {
  return requestClient.delete(`/api/iam/menus/${id}`);
}

export {
  createMenu,
  deleteMenu,
  getMenuChildren,
  getMenuList,
  getMenuListForGrid,
  getMenuRoots,
  isMenuNameExists,
  isMenuPathExists,
  updateMenu,
};
