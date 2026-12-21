<script lang="ts" setup>
import type { TreeOption } from 'naive-ui';

import type { AuthCodeApi } from '#/features/iam/api';
import type { SystemMenuApi } from '#/features/iam/api';
import type { SystemTenantApi } from '#/features/iam/api';

import { computed, h, ref, shallowRef } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { IconifyIcon } from '@vben/icons';

import {
  NAlert,
  NButton,
  NCheckbox,
  NCollapse,
  NCollapseItem,
  NEmpty,
  NInput,
  NSpin,
  NTabPane,
  NTabs,
  NTag,
  NTree,
} from 'naive-ui';

import { useVbenForm } from '#/adapter/form';
import { message } from '#/adapter/naive';
import {
  filterAuthCodesByKeyword,
  groupAuthCodesByModule,
} from '#/features/iam/composables/use-auth-code-groups';
import type {
  AuthCodeModuleGroup,
  AuthCodeResourceGroup,
} from '#/features/iam/composables/use-auth-code-groups';
import {
  countMenuNodes,
  getCheckedMenuIdsWithAncestors,
} from '#/features/iam/composables/use-menu-tree';
import { getAuthCodeOptions } from '#/features/iam/api';
import { getMenuList } from '#/features/iam/api';
import { createTenant, getTenantList, updateTenant } from '#/features/iam/api';
import { $t } from '#/locales';

import { useSchema } from '../data';

type ResourceGroup = AuthCodeResourceGroup<AuthCodeApi.AuthCodeOption>;
type ModuleGroup = AuthCodeModuleGroup<AuthCodeApi.AuthCodeOption>;

const emit = defineEmits(['success']);
const formData = ref<SystemTenantApi.SystemTenant>();
const createDefaults = ref<
  Omit<Partial<SystemTenantApi.SystemTenant>, 'status'> & {
    adminRoleCode?: string;
    status?: number | string;
  }
>({});
const menuTree = shallowRef<SystemMenuApi.SystemMenu[]>([]);
const checkedMenuIds = ref<number[]>([]);
const checkedTreeKeys = ref<number[]>([]);
const authCodeOptions = shallowRef<AuthCodeApi.AuthCodeOption[]>([]);
const selectedAuthCodeIds = ref<number[]>([]);
const authCodeKeyword = ref('');
const initializationLoading = ref(false);

const getTitle = computed(() => {
  return formData.value?.id
    ? $t('ui.actionTitle.edit', [$t('system.tenant.name')])
    : $t('ui.actionTitle.create', [$t('system.tenant.name')]);
});

const filteredAuthCodeOptions = computed(() =>
  filterAuthCodesByKeyword(authCodeOptions.value, authCodeKeyword.value),
);

const moduleGroups = computed<ModuleGroup[]>(() =>
  groupAuthCodesByModule(filteredAuthCodeOptions.value),
);

const selectedAuthCodeCount = computed(() => selectedAuthCodeIds.value.length);

/** NTree 只认 TreeOption：把 SystemMenu 树逐项映射（children 递归处理）。 */
function toMenuTreeOptions(
  menus: SystemMenuApi.SystemMenu[],
): TreeOption[] {
  return menus.map((menu) => ({
    children:
      menu.children && menu.children.length > 0
        ? toMenuTreeOptions(menu.children)
        : undefined,
    key: menu.id,
    label: menu.meta?.title || menu.name,
  }));
}

const menuTreeOptions = computed(() => toMenuTreeOptions(menuTree.value));

const [Form, formApi] = useVbenForm({
  layout: 'vertical',
  schema: useSchema(),
  showDefaultActions: false,
  wrapperClass: 'grid-cols-1',
});

function findMenuById(
  menus: SystemMenuApi.SystemMenu[],
  id: number,
): SystemMenuApi.SystemMenu | undefined {
  for (const menu of menus) {
    if (menu.id === id) return menu;
    const found = findMenuById(menu.children ?? [], id);
    if (found) return found;
  }
  return undefined;
}

function renderMenuLabel({ option }: { option: TreeOption }) {
  // TreeOption 本身不带 meta：按 key 回查原始 SystemMenu 树取图标/标题，
  // 不把 TreeOption 强转成 SystemMenu。
  const menu =
    typeof option.key === 'number'
      ? findMenuById(menuTree.value, option.key)
      : undefined;
  const icon = menu?.meta?.icon;
  const title = menu?.meta?.title || option.label || option.key;
  return icon
    ? h('span', { class: 'flex items-center gap-1' }, [
        h(IconifyIcon, { class: 'size-4 shrink-0', icon }),
        h('span', String(title)),
      ])
    : h('span', String(title));
}

/** 收集一棵租户子树全部 id（含根节点自身），用于父租户防成环校验 */
function collectTenantSubtreeIds(
  node: SystemTenantApi.SystemTenant,
): Set<number> {
  const ids = new Set<number>([node.id]);
  (node.children ?? []).forEach((child) => {
    collectTenantSubtreeIds(child).forEach((id) => ids.add(id));
  });
  return ids;
}

/** targetId 是否落在 ancestorId 的子树里（含自身） */
function isInTenantSubtree(
  nodes: SystemTenantApi.SystemTenant[],
  ancestorId: number,
  targetId: number,
): boolean {
  for (const node of nodes) {
    if (node.id === ancestorId) {
      return collectTenantSubtreeIds(node).has(targetId);
    }
    if (isInTenantSubtree(node.children ?? [], ancestorId, targetId)) {
      return true;
    }
  }
  return false;
}

function idsOfResource(resource: ResourceGroup) {
  return resource.children.map((item) => item.id);
}

function idsOfModule(module: ModuleGroup) {
  return module.resources.flatMap((resource) => idsOfResource(resource));
}

function isChecked(ids: number[]) {
  return (
    ids.length > 0 && ids.every((id) => selectedAuthCodeIds.value.includes(id))
  );
}

function isIndeterminate(ids: number[]) {
  const count = ids.filter((id) =>
    selectedAuthCodeIds.value.includes(id),
  ).length;
  return count > 0 && count < ids.length;
}

function toggleAuthCodeIds(ids: number[], checked: boolean) {
  const idSet = new Set(ids);
  const nextIds = selectedAuthCodeIds.value.filter((id) => !idSet.has(id));
  if (checked) nextIds.push(...ids);
  selectedAuthCodeIds.value = [...new Set(nextIds)];
}

function selectedIn(ids: number[]) {
  return ids.filter((id) => selectedAuthCodeIds.value.includes(id)).length;
}

/**
 * 新建租户默认不勾选任何菜单与权限码（默认最小权限，P1-16）：
 * 原先默认全选全部叶子菜单 + 全部权限码，新租户开箱即得全部管理权限。
 * 用户按需勾选；提交时仍要求至少各选一项（见 onConfirm）。
 */
function resetInitializationSelections() {
  checkedTreeKeys.value = [];
  checkedMenuIds.value = [];
  selectedAuthCodeIds.value = [];
  authCodeKeyword.value = '';
}

function resetForm() {
  formApi.reset();
  formApi.setValues(formData.value || createDefaults.value);
  if (!formData.value?.id) resetInitializationSelections();
}

const [Modal, modalApi] = useVbenModal<SystemTenantApi.SystemTenant>({
  async onConfirm() {
    if (!formData.value?.id) {
      const values = await formApi.getValues();
      if (!values.adminUsername) {
        message.warning(
          $t('ui.formRules.required', [$t('system.tenant.adminUsername')]),
        );
        return;
      }
      // 管理员密码强度走 data.ts 里的 zod 规则（与后端同口径），
      // 不再手工判 length < 6（P1-2）。
    }
    if (!formData.value?.id && checkedMenuIds.value.length === 0) {
      message.warning($t('system.tenant.selectAtLeastOneMenu'));
      return;
    }
    if (!formData.value?.id && selectedAuthCodeIds.value.length === 0) {
      message.warning($t('system.tenant.selectAtLeastOneAuthCode'));
      return;
    }
    const { valid } = await formApi.validate();
    if (!valid) return;

    modalApi.lock();
    const data = await formApi.getValues();
    try {
      // 编辑时防成环：父租户不能选自身或自己的子孙（P1-19）。
      if (formData.value?.id && data.parentId) {
        const tree = await getTenantList();
        if (
          isInTenantSubtree(tree.items, formData.value.id, data.parentId)
        ) {
          message.error('父租户不能选择自身或其子孙租户');
          return;
        }
      }
      // adminRoleCode 只作表单默认值，不提交（原代码提交前 delete）。
      const submitData: Omit<
        SystemTenantApi.SystemTenant,
        'createTime' | 'id' | 'updateTime'
      > = {
        address: data.address,
        adminRoleName: data.adminRoleName,
        code: data.code,
        contactName: data.contactName,
        contactPhone: data.contactPhone,
        domain: data.domain,
        intro: data.intro,
        name: data.name,
        parentId: data.parentId,
        status: data.status,
      };
      if (!formData.value?.id) {
        // 新建才提交管理员账号与初始菜单/权限码；编辑时后端保留原值。
        submitData.adminPassword = data.adminPassword;
        submitData.adminUsername = data.adminUsername;
        submitData.authCodeIds = selectedAuthCodeIds.value;
        submitData.menuIds = checkedMenuIds.value;
      }
      if (submitData.status !== undefined) {
        submitData.status = String(submitData.status);
      }
      await (formData.value?.id
        ? updateTenant(formData.value.id, submitData)
        : createTenant(submitData));
      message.success(
        formData.value?.id
          ? $t('ui.actionMessage.editSuccess', [$t('system.tenant.name')])
          : $t('ui.actionMessage.createSuccess', [$t('system.tenant.name')]),
      );
      modalApi.close();
      emit('success');
    } catch {
      // 请求失败由全局错误拦截器统一弹错，不在这里重复弹两遍。
    } finally {
      modalApi.lock(false);
    }
  },
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = modalApi.getData();
    formApi.reset();
    if (data?.id) {
      formData.value = data;
      createDefaults.value = {};
      formApi.setValues(data);
      return;
    }

    formData.value = undefined;
    initializationLoading.value = true;
    try {
      const [menus, authCodes] = await Promise.all([
        getMenuList(),
        getAuthCodeOptions(),
      ]);
      menuTree.value = Array.isArray(menus) ? menus : [];
      authCodeOptions.value = Array.isArray(authCodes) ? authCodes : [];
      createDefaults.value = {
        adminRoleCode: 'tenant_super',
        adminRoleName: $t('system.tenant.defaultAdminRoleName'),
        status: '1',
      };
      formApi.setValues(createDefaults.value);
      resetInitializationSelections();
    } finally {
      initializationLoading.value = false;
    }
  },
});
</script>

<template>
  <Modal :title="getTitle" class="w-[94vw] max-w-[920px]">
    <NTabs v-if="!formData?.id" animated type="line">
      <NTabPane display-directive="show" name="base" :tab="$t('system.tenant.baseInfo')">
        <Form class="mx-4" />
      </NTabPane>

      <NTabPane display-directive="show" name="menus" :tab="$t('system.tenant.initialMenus')">
        <NSpin :show="initializationLoading">
          <NAlert class="mb-2" type="info">
            默认未勾选任何菜单（最小权限），请按需勾选；提交时至少选择一项。
          </NAlert>
          <div class="mb-2 flex justify-end">
            <NTag type="info">
              {{
                $t('system.tenant.menuSelected', [
                  checkedMenuIds.length,
                  countMenuNodes(menuTree),
                ])
              }}
            </NTag>
          </div>
          <NTree
            :checked-keys="checkedTreeKeys"
            :data="menuTreeOptions"
            :default-expand-all="true"
            :render-label="renderMenuLabel"
            block-line
            cascade
            checkable
            check-strategy="child"
            key-field="key"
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
      </NTabPane>

      <NTabPane display-directive="show" name="auth-codes" :tab="$t('system.tenant.initialAuthCodes')">
        <div class="space-y-3">
          <NAlert type="info">
            默认未勾选任何权限码（最小权限），请按需勾选；提交时至少选择一项。
          </NAlert>
          <div class="flex items-center gap-3">
            <NInput
              v-model:value="authCodeKeyword"
              clearable
              :placeholder="$t('system.role.authCodeSearchPlaceholder')"
            />
            <NTag type="info" class="shrink-0">
              {{
                $t('system.role.authCodeSelected', [
                  selectedAuthCodeCount,
                  authCodeOptions.length,
                ])
              }}
            </NTag>
          </div>

          <NSpin :show="initializationLoading">
            <NCollapse
              v-if="moduleGroups.length > 0"
              :default-expanded-names="
                moduleGroups.map((group) => group.module)
              "
              style="max-height: 520px; overflow: auto"
            >
              <NCollapseItem
                v-for="module in moduleGroups"
                :key="module.module"
                :name="module.module"
              >
                <template #header>
                  <div class="flex items-center gap-2">
                    <NCheckbox
                      :checked="isChecked(idsOfModule(module))"
                      :indeterminate="isIndeterminate(idsOfModule(module))"
                      @click.stop
                      @update:checked="
                        (checked) =>
                          toggleAuthCodeIds(idsOfModule(module), checked)
                      "
                    />
                    <span>{{ module.module }}</span>
                    <NTag size="small">
                      {{ selectedIn(idsOfModule(module)) }} /
                      {{ idsOfModule(module).length }}
                    </NTag>
                  </div>
                </template>

                <NCollapse
                  :default-expanded-names="
                    module.resources.map((resource) => resource.resource)
                  "
                >
                  <NCollapseItem
                    v-for="resource in module.resources"
                    :key="resource.resource"
                    :name="resource.resource"
                  >
                    <template #header>
                      <div class="flex items-center gap-2 pl-4">
                        <NCheckbox
                          :checked="isChecked(idsOfResource(resource))"
                          :indeterminate="
                            isIndeterminate(idsOfResource(resource))
                          "
                          @click.stop
                          @update:checked="
                            (checked) =>
                              toggleAuthCodeIds(
                                idsOfResource(resource),
                                checked,
                              )
                          "
                        />
                        <span>{{ resource.resource }}</span>
                        <NTag size="small">
                          {{ selectedIn(idsOfResource(resource)) }} /
                          {{ resource.children.length }}
                        </NTag>
                      </div>
                    </template>

                    <div class="grid grid-cols-1 gap-2 pl-10 md:grid-cols-2">
                      <NCheckbox
                        v-for="item in resource.children"
                        :key="item.id"
                        :checked="selectedAuthCodeIds.includes(item.id)"
                        @update:checked="
                          (checked) => toggleAuthCodeIds([item.id], checked)
                        "
                      >
                        <div class="flex flex-col">
                          <span>{{ item.name }}</span>
                          <span class="text-xs text-gray-400">
                            {{ item.action }} · {{ item.code }}
                          </span>
                        </div>
                      </NCheckbox>
                    </div>
                  </NCollapseItem>
                </NCollapse>
              </NCollapseItem>
            </NCollapse>
            <NEmpty
              v-if="!initializationLoading && moduleGroups.length === 0"
              :description="$t('common.noData')"
              class="py-12"
            />
          </NSpin>
        </div>
      </NTabPane>
    </NTabs>

    <Form v-else class="mx-4" />

    <template #prepend-footer>
      <div class="flex-auto">
        <NButton type="error" @click="resetForm">
          {{ $t('common.reset') }}
        </NButton>
      </div>
    </template>
  </Modal>
</template>
