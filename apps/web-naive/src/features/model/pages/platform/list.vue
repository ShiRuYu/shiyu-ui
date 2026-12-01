<script lang="ts" setup>
import type {
  OnActionClickParams,
  VxeTableGridOptions,
} from '#/adapter/vxe-table';
import type { PlatformApi } from '#/features/model';

import { Page, useVbenModal } from '@vben/common-ui';
import { Plus } from '@vben/icons';

import { NButton } from 'naive-ui';

import { message } from '#/adapter/naive';
import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  deletePlatform,
  getPlatformPage,
  reloadPlatforms,
  setDefaultPlatform,
} from '#/features/model';
import { $t } from '#/locales';

import { useColumns, useGridFormSchema } from './data';
import Form from './modules/form.vue';
import { deleteGridRow, normalizeGridQuery } from '../shared';

const [FormModal, formModalApi] = useVbenModal({
  connectedComponent: Form,
  destroyOnClose: true,
});

function onEdit(row: PlatformApi.PlatformItem) {
  formModalApi.setData(row).open();
}

function onCreate() {
  formModalApi.setData({}).open();
}

function onDelete(row: PlatformApi.PlatformItem) {
  void deleteGridRow({
    deleteFn: deletePlatform,
    deletingMessage: $t('agent.platformDeleting'),
    id: row.id,
    name: row.name,
    refresh: refreshGrid,
  });
}

async function onReload() {
  try {
    await reloadPlatforms();
    message.success($t('ui.actionMessage.operationSuccess'));
  } catch {
    message.error($t('ui.actionMessage.operationFailed'));
  }
}

async function onSetDefault(row: PlatformApi.PlatformItem) {
  try {
    await setDefaultPlatform(row.id);
    message.success($t('agent.platformSetDefault', { name: row.name }));
    refreshGrid();
  } catch {
    message.error($t('ui.actionMessage.operationFailed'));
  }
}

function onActionClick({
  code,
  row,
}: OnActionClickParams<PlatformApi.PlatformItem>) {
  switch (code) {
    case 'delete': {
      onDelete(row);
      break;
    }
    case 'edit': {
      onEdit(row);
      break;
    }
    case 'setDefault': {
      onSetDefault(row);
      break;
    }
  }
}

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions: {
    schema: useGridFormSchema(),
    submitOnChange: true,
  },
  gridEvents: {},
  gridOptions: {
    columns: useColumns(onActionClick),
    height: 'auto',
    keepSource: true,
    pagerConfig: { enabled: true },
    proxyConfig: {
      ajax: {
        query: async (params, formValues) => {
          return await getPlatformPage(normalizeGridQuery(params, formValues));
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

function refreshGrid() {
  gridApi.query();
}
</script>

<template>
  <Page auto-content-height>
    <FormModal @success="refreshGrid" />
    <Grid :table-title="$t('system.platform.list')">
      <template #toolbar-tools>
        <NButton
          type="info"
          class="mr-2"
          @click="onReload"
          v-access:code="['agent:platform:edit']"
        >
          {{ $t('system.platform.reload') }}
        </NButton>
        <NButton
          type="primary"
          @click="onCreate"
          v-access:code="['agent:platform:create']"
        >
          <Plus class="size-5" />
          {{ $t('ui.actionTitle.create', [$t('system.platform.name')]) }}
        </NButton>
      </template>
    </Grid>
  </Page>
</template>
