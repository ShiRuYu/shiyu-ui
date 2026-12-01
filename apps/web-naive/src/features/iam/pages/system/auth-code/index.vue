<script lang="ts" setup>
import type { DataTableColumns } from 'naive-ui';

import type { AuthCodeModuleGroup } from '#/features/iam/composables/use-auth-code-groups';
import type { AuthCodeApi } from '#/features/iam/api';

import { computed, h, shallowRef } from 'vue';

import { Page, useVbenModal } from '@vben/common-ui';
import { Plus } from '@vben/icons';
import { useAccessStore } from '@vben/stores';

import {
  NButton,
  NCollapse,
  NCollapseItem,
  NDataTable,
  NEmpty,
  NInput,
  NPagination,
  NPopconfirm,
  NSpin,
  NTag,
} from 'naive-ui';

import { message } from '#/adapter/naive';
import { groupAuthCodesByModule } from '#/features/iam/composables/use-auth-code-groups';
import { deleteAuthCode, getAuthCodePage } from '#/features/iam/api';
import { $t } from '#/locales';

import Form from './modules/form.vue';

type ModuleGroup = AuthCodeModuleGroup<AuthCodeApi.AuthCodeItem>;

const codes = shallowRef<AuthCodeApi.AuthCodeItem[]>([]);
const keyword = shallowRef('');
const loading = shallowRef(false);
const pageNo = shallowRef(1);
const pageSize = shallowRef(10);
const total = shallowRef(0);
const accessStore = useAccessStore();
const can = (code: string) => accessStore.accessCodes.includes(code);

const [FormModal, formModalApi] = useVbenModal({
  connectedComponent: Form,
  destroyOnClose: true,
});

function onEdit(row: AuthCodeApi.AuthCodeItem) {
  formModalApi.setData(row).open();
}

function onCreate() {
  formModalApi.setData({}).open();
}

function refreshGrid() {
  loading.value = true;
  getAuthCodePage({
    // 分页参数名以请求拦截器为准：这里传 page，拦截器统一改写为 pageNum。
    page: pageNo.value,
    pageSize: pageSize.value,
    // 关键词搜索只按 code 走服务端过滤（后端 AuthCodePageRequest 支持 code/name，
    // 单个输入框同时传两者会变成 AND，改窄搜索范围，故只传 code）。
    code: keyword.value.trim() || undefined,
  })
    .then((data) => {
      codes.value = data.items ?? [];
      total.value = data.total ?? 0;
    })
    .catch((error) => {
      message.error(error?.message ?? '权限码列表加载失败，请稍后重试');
    })
    .finally(() => {
      loading.value = false;
    });
}

function onDelete(row: AuthCodeApi.AuthCodeItem) {
  const hideLoading = message.loading($t('common.deleting'), {
    duration: 0,
  });
  deleteAuthCode(row.id)
    .then(() => {
      message.success($t('ui.actionMessage.deleteSuccess', [row.name]));
      refreshGrid();
    })
    .catch((error) => {
      message.error(error?.message ?? '删除失败，请稍后重试');
    })
    .finally(() => hideLoading.destroy());
}

/**
 * 分组直接按当前页数据算：服务端分页只返回当前页的权限码，
 * 同一模块/资源的权限码可能分散在不同页，这里只展示本页内的分组；
 * 要看全量分组需服务端返回全量（或调 /options 全量接口再分组）。
 */
const groups = computed<ModuleGroup[]>(() =>
  groupAuthCodesByModule(codes.value),
);

function columns(): DataTableColumns<AuthCodeApi.AuthCodeItem> {
  return [
    { key: 'id', title: 'ID', width: 70 },
    { key: 'name', title: $t('system.authCode.name'), minWidth: 160 },
    { key: 'action', title: $t('system.authCode.action'), width: 110 },
    { key: 'code', title: $t('system.authCode.code'), minWidth: 220 },
    {
      key: 'operation',
      title: $t('system.authCode.operation'),
      width: 140,
      render: (row) =>
        h('div', { class: 'flex gap-2' }, [
          ...(can('system:auth-code:update')
            ? [
                h(
                  NButton,
                  { text: true, type: 'primary', onClick: () => onEdit(row) },
                  { default: () => $t('common.edit') },
                ),
              ]
            : []),
          ...(can('system:auth-code:delete')
            ? [
                h(
                  NPopconfirm,
                  { onPositiveClick: () => onDelete(row) },
                  {
                    default: () => $t('ui.actionMessage.deleteConfirm'),
                    trigger: () =>
                      h(
                        NButton,
                        { text: true, type: 'error' },
                        { default: () => $t('common.delete') },
                      ),
                  },
                ),
              ]
            : []),
        ]),
    },
  ];
}

refreshGrid();
</script>

<template>
  <Page auto-content-height>
    <FormModal @success="refreshGrid" />
    <div class="flex h-full flex-col gap-4">
      <div class="flex items-center gap-3">
        <NInput
          v-model:value="keyword"
          clearable
          class="max-w-md"
          :placeholder="$t('system.authCode.searchPlaceholder')"
          @clear="
            pageNo = 1;
            refreshGrid();
          "
          @keyup.enter="
            pageNo = 1;
            refreshGrid();
          "
        />
        <NButton
          type="primary"
          @click="onCreate"
          v-access:code="['system:auth-code:create']"
        >
          <Plus class="size-5" />
          {{ $t('ui.actionTitle.create', [$t('system.authCode.title')]) }}
        </NButton>
      </div>

      <NSpin :show="loading">
        <NCollapse
          :key="groups.map((group) => group.module).join(',')"
          v-if="groups.length > 0"
          :default-expanded-names="groups.map((group) => group.module)"
        >
          <NCollapseItem
            v-for="module in groups"
            :key="module.module"
            :name="module.module"
          >
            <template #header>
              <div class="flex items-center gap-2">
                <span class="font-medium">{{ module.module }}</span>
                <NTag size="small">
                  {{
                    module.resources.reduce(
                      (total, resource) => total + resource.children.length,
                      0,
                    )
                  }}
                </NTag>
              </div>
            </template>

            <NCollapse
              :key="
                module.resources.map((resource) => resource.resource).join(',')
              "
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
                    <span>{{ resource.resource }}</span>
                    <NTag size="small" type="info">
                      {{ resource.children.length }}
                    </NTag>
                  </div>
                </template>
                <NDataTable
                  :columns="columns()"
                  :data="resource.children"
                  :row-key="(row) => row.id"
                  size="small"
                  striped
                />
              </NCollapseItem>
            </NCollapse>
          </NCollapseItem>
        </NCollapse>
        <NEmpty
          v-else-if="!loading"
          :description="$t('common.noData')"
          class="py-12"
        />
      </NSpin>
      <NPagination
        v-model:page="pageNo"
        v-model:page-size="pageSize"
        :item-count="total"
        show-size-picker
        :page-sizes="[10, 20, 50, 100]"
        @update:page="refreshGrid"
        @update:page-size="
          pageNo = 1;
          refreshGrid();
        "
      />
    </div>
  </Page>
</template>
