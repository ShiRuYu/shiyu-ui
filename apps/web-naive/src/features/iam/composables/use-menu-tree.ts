import type { SystemMenuApi } from '#/features/iam/api';

/**
 * 菜单树公共工具。原先角色菜单授权弹窗与租户初始菜单页签各写一份
 * flatten/getCheckedMenuIds，在此收敛为一份。
 */

export interface FlatMenuNode {
  hasChildren: boolean;
  id: number;
  parentId?: number;
}

export function flattenMenuTree(
  menus: SystemMenuApi.SystemMenu[],
  parentId?: number,
): FlatMenuNode[] {
  return menus.flatMap((menu) => {
    const children = menu.children ?? [];
    return [
      {
        hasChildren: children.length > 0,
        id: Number(menu.id),
        parentId,
      },
      ...flattenMenuTree(children, Number(menu.id)),
    ];
  });
}

/** 勾选反推完整授权：叶子勾选要补上所有祖先菜单 ID */
export function getCheckedMenuIdsWithAncestors(
  menus: SystemMenuApi.SystemMenu[],
  treeKeys: number[],
): number[] {
  const menuMap = new Map(
    flattenMenuTree(menus).map((menu) => [menu.id, menu]),
  );
  const checkedIds = new Set<number>();
  for (const id of treeKeys) {
    let current = menuMap.get(id);
    while (current) {
      checkedIds.add(current.id);
      current = current.parentId ? menuMap.get(current.parentId) : undefined;
    }
  }
  return [...checkedIds];
}

/** 树节点总数（含父级） */
export function countMenuNodes(menus: SystemMenuApi.SystemMenu[]): number {
  return menus.reduce(
    (total, node) => total + 1 + countMenuNodes(node.children ?? []),
    0,
  );
}
