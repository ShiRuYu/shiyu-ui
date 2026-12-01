<script lang="ts" setup>
import type {
  AuthCodeModuleGroup,
  AuthCodeResourceGroup,
} from '#/features/iam/composables/use-auth-code-groups';
import type { AuthCodeApi } from '#/features/iam/api';
import type { SystemRoleApi } from '#/features/iam/api';

import { computed, shallowRef } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { useUserStore } from '@vben/stores';

import {
  NAlert,
  NCheckbox,
  NCollapse,
  NCollapseItem,
  NEmpty,
  NInput,
  NSpin,
  NTag,
} from 'naive-ui';

import { message } from '#/adapter/naive';
import {
  filterAuthCodesByKeyword,
  groupAuthCodesByModule,
} from '#/features/iam/composables/use-auth-code-groups';
import {
  getAuthCodeOptions,
  getRoleAuthCodes,
  replaceRoleAuthCodes,
} from '#/features/iam/api';
import { $t } from '#/locales';

type ResourceGroup = AuthCodeResourceGroup<AuthCodeApi.AuthCodeOption>;
type ModuleGroup = AuthCodeModuleGroup<AuthCodeApi.AuthCodeOption>;

const role = shallowRef<SystemRoleApi.SystemRole>();
const userStore = useUserStore();
const options = shallowRef<AuthCodeApi.AuthCodeOption[]>([]);
const selectedCodes = shallowRef<string[]>([]);
const keyword = shallowRef('');
const loading = shallowRef(false);
const tenantId = shallowRef<null | number>(null);

const title = computed(() => {
  return `${$t('system.role.assignAuthCode')} - ${role.value?.name ?? ''}`;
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

const filteredOptions = computed(() =>
  filterAuthCodesByKeyword(options.value, keyword.value),
);

const moduleGroups = computed<ModuleGroup[]>(() =>
  groupAuthCodesByModule(filteredOptions.value),
);

const selectedCount = computed(() => selectedCodes.value.length);
const totalCount = computed(() => options.value.length);

function codesOfResource(resource: ResourceGroup) {
  return resource.children.map((item) => item.code);
}

function codesOfModule(module: ModuleGroup) {
  return module.resources.flatMap((resource) => codesOfResource(resource));
}

function isChecked(codes: string[]) {
  return (
    codes.length > 0 &&
    codes.every((code) => selectedCodes.value.includes(code))
  );
}

function isIndeterminate(codes: string[]) {
  const count = codes.filter((code) =>
    selectedCodes.value.includes(code),
  ).length;
  return count > 0 && count < codes.length;
}

function toggleCodes(codes: string[], checked: boolean) {
  const codeSet = new Set(codes);
  const nextCodes = selectedCodes.value.filter((code) => !codeSet.has(code));
  if (checked) nextCodes.push(...codes);
  selectedCodes.value = [...new Set(nextCodes)];
}

function selectedIn(codes: string[]) {
  return codes.filter((code) => selectedCodes.value.includes(code)).length;
}

const [Modal, modalApi] = useVbenModal<SystemRoleApi.SystemRole>({
  async onConfirm() {
    if (!role.value?.id || tenantId.value === null) return;
    modalApi.lock();
    try {
      await replaceRoleAuthCodes(
        role.value.id,
        tenantId.value,
        selectedCodes.value,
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
    keyword.value = '';
    loading.value = true;
    try {
      // 授权读写都按角色自身的租户走，不要用当前登录租户（P1-15）；
      // 角色本身没有 tenantId 时才回落到当前租户。
      tenantId.value = data?.tenantId ?? userStore.currentTenantId ?? null;
      const [allOptions, assignedCodes] = await Promise.all([
        getAuthCodeOptions(),
        data?.id && tenantId.value !== null
          ? getRoleAuthCodes(data.id, tenantId.value)
          : Promise.resolve([]),
      ]);
      options.value = Array.isArray(allOptions) ? allOptions : [];
      selectedCodes.value = Array.isArray(assignedCodes) ? assignedCodes : [];
    } finally {
      loading.value = false;
    }
  },
});
</script>

<template>
  <Modal :title="title" class="w-[92vw] max-w-[720px]">
    <div class="space-y-3">
      <NAlert v-if="tenantMismatch" type="warning">
        该角色属于租户 {{ role?.tenantId }}，与当前登录租户不一致；
        本次授权读取与保存均按角色所属租户处理。
      </NAlert>
      <div class="flex items-center gap-3">
        <NInput
          v-model:value="keyword"
          clearable
          :placeholder="$t('system.role.authCodeSearchPlaceholder')"
        />
        <NTag type="info" class="shrink-0">
          {{ $t('system.role.authCodeSelected', [selectedCount, totalCount]) }}
        </NTag>
      </div>

      <NSpin :show="loading">
        <NCollapse
          v-if="moduleGroups.length > 0"
          :default-expanded-names="moduleGroups.map((group) => group.module)"
        >
          <NCollapseItem
            v-for="module in moduleGroups"
            :key="module.module"
            :name="module.module"
          >
            <template #header>
              <div class="flex items-center gap-2">
                <NCheckbox
                  :checked="isChecked(codesOfModule(module))"
                  :indeterminate="isIndeterminate(codesOfModule(module))"
                  @click.stop
                  @update:checked="
                    (checked) => toggleCodes(codesOfModule(module), checked)
                  "
                />
                <span>{{ module.module }}</span>
                <NTag size="small">
                  {{ selectedIn(codesOfModule(module)) }} /
                  {{ codesOfModule(module).length }}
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
                      :checked="isChecked(codesOfResource(resource))"
                      :indeterminate="
                        isIndeterminate(codesOfResource(resource))
                      "
                      @click.stop
                      @update:checked="
                        (checked) =>
                          toggleCodes(codesOfResource(resource), checked)
                      "
                    />
                    <span>{{ resource.resource }}</span>
                    <NTag size="small">
                      {{ selectedIn(codesOfResource(resource)) }} /
                      {{ resource.children.length }}
                    </NTag>
                  </div>
                </template>

                <div class="grid grid-cols-1 gap-2 pl-10 md:grid-cols-2">
                  <NCheckbox
                    v-for="item in resource.children"
                    :key="item.code"
                    :checked="selectedCodes.includes(item.code)"
                    @update:checked="
                      (checked) => toggleCodes([item.code], checked)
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
          v-if="!loading && moduleGroups.length === 0"
          :description="$t('common.noData')"
          class="py-12"
        />
      </NSpin>
    </div>
  </Modal>
</template>
