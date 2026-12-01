/**
 * 权限码按 模块 → 资源 两级分组。
 * 原先角色授权弹窗、租户初始权限码页签、权限码列表页各写一份同样的分组逻辑，
 * 在此收敛为一份；分组只作用于当前已加载的数据。
 */

export interface AuthCodeResourceGroup<T> {
  resource: string;
  children: T[];
}

export interface AuthCodeModuleGroup<T> {
  module: string;
  resources: AuthCodeResourceGroup<T>[];
}

export function groupAuthCodesByModule<
  T extends { module: string; resource: string },
>(items: T[]): AuthCodeModuleGroup<T>[] {
  const modules = new Map<string, Map<string, T[]>>();
  items.forEach((item) => {
    const resources = modules.get(item.module) ?? new Map();
    const resource = item.resource || '-';
    const list = resources.get(resource) ?? [];
    list.push(item);
    resources.set(resource, list);
    modules.set(item.module, resources);
  });
  return [...modules.entries()].map(([module, resources]) => ({
    module,
    resources: [...resources.entries()].map(([resource, children]) => ({
      resource,
      children,
    })),
  }));
}

/** 权限码关键词过滤（名称 / 编码 / 模块 / 资源 / 动作任一命中） */
export function filterAuthCodesByKeyword<
  T extends {
    action: string;
    code: string;
    module: string;
    name: string;
    resource: string;
  },
>(items: T[], keyword: string): T[] {
  const value = keyword.trim().toLowerCase();
  if (!value) return items;
  return items.filter((item) =>
    [item.name, item.code, item.module, item.resource, item.action].some(
      (field) => field.toLowerCase().includes(value),
    ),
  );
}
