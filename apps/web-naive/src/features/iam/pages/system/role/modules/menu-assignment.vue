<script lang="ts" setup>
import type { TreeOption } from 'naive-ui';

import type { SystemMenuApi, SystemRoleApi } from '#/features/iam/api';

import { computed, h, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { IconifyIcon } from '@vben/icons';
import { useUserStore } from '@vben/stores';

import { NAlert, NSpin, NTree } from 'naive-ui';

import { message } from '#/adapter/naive';
import {
  flattenMenuTree,
  getCheckedMenuIdsWithAncestors,
} from '#/features/iam/composables/use-menu-tree';
import { getMenuList } from '#/features/iam/api';
import { getRoleDetail, replaceRoleMenus } from '#/features/iam/api';
import { $t } from '#/locales';

const userStore = useUserStore();
const role = ref<SystemRoleApi.SystemRole>();
const menuTree = ref<SystemMenuApi.SystemMenu[]>([]);
const checkedMenuIds = ref<number[]>([]);
const checkedTreeKeys = ref<number[]>([]);
const loading = ref(false);
const tenantId = ref<null | number>(null);

const title = computed(() => {
  return `${$t('system.role.assignMenu')} - ${role.value?.name ?? ''}`;
});

/** 角色所属租户与当前租户不一致时提示：读写都按角色自身租户走 */
const tenantMismatch = computed(() => {
  return (
    role.value?.tenantId !== undefined &&
    role.value?.tenantId !== null &&
    userStore.currentTenantId !== null &&
    userStore.currentTenantId !== undefined &&
    role.value.tenantId !== userStore.currentTenantId
  );
});

function renderLabel({ option }: { option: TreeOption }) {
  const menu = option as unknown as SystemMenuApi.SystemMenu;
  const icon = menu.meta?.icon;
  const label = menu.meta?.title || option.label || option.key;
  return icon
    ? h('span', { class: 'flex items-center gap-1' }, [
        h(IconifyIcon, { icon, class: 'size-4 shrink-0' }),
        h('span', String(label)),
      ])
    : h('span', String(label));
}

/**
 * 回显时保留已授的父级菜单 ID（P1-17）：
 * 树用 check-strategy="all"，已授集合（含父级）直接作为勾选 keys，
 * 否则仅授了父级的角色打开弹窗会显示未勾选，一确认就被静默清掉授权。
 */
function getCheckedTreeKeys(menuIds: number[]) {
  const granted = new Set(menuIds);
  return flattenMenuTree(menuTree.value)
    .filter((menu) => granted.has(menu.id))
    .map((menu) => menu.id);
}

async function loadAssignedMenus() {
  if (!role.value?.id || tenantId.value === null) {
    checkedMenuIds.value = [];
    checkedTreeKeys.value = [];
    return;
  }
  loading.value = true;
  try {
    const detail = await getRoleDetail(role.value.id, tenantId.value);
    checkedMenuIds.value = (detail.permissions ?? []).map(Number);
    checkedTreeKeys.value = getCheckedTreeKeys(checkedMenuIds.value);
  } finally {
    loading.value = false;
  }
}

const [Modal, modalApi] = useVbenModal<SystemRoleApi.SystemRole>({
  async onConfirm() {
    if (!role.value?.id || tenantId.value === null) return;
    modalApi.lock();
    try {
      await replaceRoleMenus(
        role.value.id,
        tenantId.value,
        checkedMenuIds.value,
      );
      message.success($t('ui.actionMessage.operationSuccess'));
      modalApi.close();
    } catch {
      // 请求失败由全局错误拦截器统一弹错，不在这里重复弹两遍。
    } finally {
      modalApi.lock(false);
    }
  },
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = modalApi.getData();
    role.value = data;
    loading.value = true;
    try {
      const menus =
        menuTree.value.length === 0 ? await getMenuList() : menuTree.value;
      if (menuTree.value.length === 0) {
        menuTree.value = Array.isArray(menus) ? menus : [];
      }
      // 授权读写都按角色自身的租户走，不要用当前登录租户（P1-15）；
      // 角色本身没有 tenantId 时才回落到当前租户。
      tenantId.value =
        data?.tenantId ?? userStore.currentTenantId ?? null;
      if (data?.id) {
        await loadAssignedMenus();
      } else {
        checkedMenuIds.value = [];
        checkedTreeKeys.value = [];
      }
    } finally {
      loading.value = false;
    }
  },
});
</script>

<template>
  <Modal :title="title" class="w-[92vw] max-w-[640px]">
    <NAlert v-if="tenantMismatch" class="mb-3" type="warning">
      该角色属于租户 {{ role?.tenantId }}，与当前登录租户不一致；
      本次授权读取与保存均按角色所属租户处理。
    </NAlert>
    <NSpin :show="loading">
      <NTree
        :checked-keys="checkedTreeKeys"
        :data="menuTree"
        :default-expand-all="true"
        :render-label="renderLabel"
        block-line
        cascade
        checkable
        check-strategy="all"
        key-field="id"
        multiple
        style="max-height: 520px; padding: 4px 0; overflow: auto"
        @update:checked-keys="
          (keys) => {
            checkedTreeKeys = keys.map(Number);
            checkedMenuIds = getCheckedMenuIdsWithAncestors(
              menuTree,
              checkedTreeKeys,
            );
          }
        "
      />
    </NSpin>
  </Modal>
</template>
