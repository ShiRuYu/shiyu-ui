<script lang="ts" setup>
import type {
  OnActionClickParams,
  VxeTableGridOptions,
} from '#/adapter/vxe-table';
import type { SystemUserApi } from '#/features/iam/api';

import { onActivated, ref } from 'vue';

import { Page, useVbenModal } from '@vben/common-ui';
import { Plus } from '@vben/icons';

import { NButton } from 'naive-ui';

import { dialog, message } from '#/adapter/naive';
import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { useDeleteConfirm } from '#/composables/useDeleteConfirm';
import { deleteUser, getUserList, resetUserPassword } from '#/features/iam/api';
import { $t } from '#/locales';

import { useColumns, useGridFormSchema } from './data';
import Form from './modules/form.vue';
import OneTimePasswordDialog from './modules/one-time-password-dialog.vue';
import TenantAssignment from './modules/tenant-assignment.vue';

/** 一次性密码弹窗的状态（P0-5 重置密码 / P0-6 新建用户） */
const passwordDialogVisible = ref(false);
const generatedPassword = ref('');
const generatedPasswordTitle = ref('一次性密码');
const generatedPasswordUsername = ref('');

function showOneTimePassword(
  password: string,
  username: string,
  title: string,
) {
  generatedPassword.value = password;
  generatedPasswordUsername.value = username;
  generatedPasswordTitle.value = title;
  passwordDialogVisible.value = true;
}

/**
 * 新建/编辑表单成功后的回调：带回一次性密码时（新建且密码留空）
 * 弹窗展示一次，关闭后无法再次查看。
 */
function onFormSuccess(plainPassword?: null | string, username?: string) {
  refreshGrid();
  if (plainPassword) {
    showOneTimePassword(plainPassword, username ?? '', '新建用户一次性密码');
  }
}

const [FormModal, formModalApi] = useVbenModal({
  connectedComponent: Form,
  destroyOnClose: true,
});

const [TenantModal, tenantModalApi] = useVbenModal({
  connectedComponent: TenantAssignment,
  destroyOnClose: true,
});

/**
 * 编辑用户
 * @param row
 */
function onEdit(row: SystemUserApi.SystemUser) {
  formModalApi.setData(row).open();
}

/**
 * 创建新用户
 */
function onCreate() {
  formModalApi.setData(null).open();
}

const onDelete = useDeleteConfirm(deleteUser, {
  nameField: 'username',
  onSuccess: refreshGrid,
});

/**
 * 重置密码
 * @param row
 */
function onResetPassword(row: SystemUserApi.SystemUser) {
  dialog.warning({
    title: $t('system.user.resetPassword'),
    content: $t('system.user.confirmResetPassword', [row.username]),
    positiveText: $t('common.confirm'),
    negativeText: $t('common.cancel'),
    onPositiveClick: async () => {
      const hideLoading = message.loading($t('system.user.resettingPassword'), {
        duration: 0,
      });
      try {
        const result = await resetUserPassword(row.id, '');
        hideLoading.destroy();
        const password =
          typeof result === 'string' ? result : result?.password;
        if (password) {
          showOneTimePassword(password, row.username, '重置密码一次性密码');
        } else {
          // 后端约定返回 {password}；未收到时说明后端契约尚未生效，
          // 密码已重置但管理员拿不到明文，不要假装成功展示。
          message.warning(
            '密码已重置，但未收到一次性密码（后端暂未返回），请手动为用户设置新密码',
          );
        }
      } catch {
        hideLoading.destroy();
        // 请求失败由全局错误拦截器统一弹错，不在这里重复弹两遍。
      }
    },
  });
}

/**
 * 表格操作按钮的回调函数
 */
function onActionClick({
  code,
  row,
}: OnActionClickParams<SystemUserApi.SystemUser>) {
  switch (code) {
    case 'assignTenant': {
      tenantModalApi.setData(row).open();
      break;
    }
    case 'delete': {
      onDelete(row);
      break;
    }
    case 'edit': {
      onEdit(row);
      break;
    }
    case 'resetPassword': {
      onResetPassword(row);
      break;
    }
  }
}

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions: {
    schema: useGridFormSchema(),
    submitOnChange: true,
    collapsedRows: 1,
    actionWrapperClass: 'flex justify-end',
  },
  gridEvents: {},
  gridOptions: {
    columns: useColumns(onActionClick),
    height: 'auto',
    keepSource: true,
    pagerConfig: {
      enabled: true,
    },
    proxyConfig: {
      ajax: {
        query: async ({ page }, formValues) => {
          const params = Object.fromEntries(
            Object.entries(formValues || {}).filter(
              ([, v]) => v !== '' && v !== null && v !== undefined,
            ),
          );
          return await getUserList({
            page: page.currentPage,
            pageSize: page.pageSize,
            ...params,
          });
        },
      },
    },
    toolbarConfig: {
      custom: true,
      export: false,
      refresh: true,
      search: true,
      zoom: true,
    },
  } as VxeTableGridOptions,
});

/**
 * 刷新表格
 */
function refreshGrid() {
  gridApi.query();
}

// keepAlive 缓存时切走只 deactivate、不卸载，切回不会重跑
// onMounted/网格 init，表格会停在切走时的状态（曾出现切回显示
// 0 条、刷新才恢复）。切回时主动重查一次；首次激活紧跟挂载，
// 网格 autoLoad 已在加载，跳过避免重复请求。
let firstActivation = true;
onActivated(() => {
  if (firstActivation) {
    firstActivation = false;
    return;
  }
  refreshGrid();
});
</script>
<template>
  <Page auto-content-height>
    <FormModal @success="onFormSuccess" />
    <TenantModal @success="refreshGrid" />
    <OneTimePasswordDialog
      v-model:visible="passwordDialogVisible"
      :password="generatedPassword"
      :title="generatedPasswordTitle"
      :username="generatedPasswordUsername"
    />
    <Grid :table-title="$t('system.user.list')">
      <template #toolbar-tools>
        <NButton
          type="primary"
          @click="onCreate"
          v-access:code="['system:user:create']"
        >
          <Plus class="size-5" />
          {{ $t('ui.actionTitle.create', [$t('system.user.name')]) }}
        </NButton>
      </template>
    </Grid>
  </Page>
</template>
