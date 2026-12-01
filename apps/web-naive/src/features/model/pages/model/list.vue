<script lang="ts" setup>
import type {
  OnActionClickParams,
  VxeTableGridOptions,
} from '#/adapter/vxe-table';
import type { ModelApi } from '#/features/model';

import { ref } from 'vue';

import { Page, useVbenModal } from '@vben/common-ui';
import { Plus } from '@vben/icons';

import { NButton, NPopconfirm } from 'naive-ui';

import { message } from '#/adapter/naive';
import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  batchDeleteModel,
  deleteModel,
  getModelPage,
  setDefaultModel,
} from '#/features/model';
import { $t } from '#/locales';

import { useColumns, useGridFormSchema } from './data';
import ChatDialog from './modules/chat-dialog.vue';
import Form from './modules/form.vue';
import { deleteGridRow, normalizeGridQuery } from '../shared';

const [ChatModal, chatModalApi] = useVbenModal({
  connectedComponent: ChatDialog,
  destroyOnClose: true,
});

const [FormModal, formModalApi] = useVbenModal({
  connectedComponent: Form,
  destroyOnClose: true,
});

const selectedIds = ref<number[]>([]);

function onEdit(row: ModelApi.ModelItem) {
  formModalApi.setData(row).open();
}

function onCreate() {
  formModalApi.setData({}).open();
}

function onDelete(row: ModelApi.ModelItem) {
  void deleteGridRow({
    deleteFn: deleteModel,
    deletingMessage: $t('agent.modelDeleting'),
    id: row.id,
    name: row.modelName,
    refresh: refreshGrid,
  });
}

async function onBatchDelete() {
  if (selectedIds.value.length === 0) {
    // 按钮在未选中时已禁用，此处仅作兜底。
    message.warning('请先选择要删除的模型');
    return;
  }
  const hideLoading = message.loading($t('common.deleting'), {
    duration: 0,
  });
  try {
    await batchDeleteModel(selectedIds.value);
    message.success(
      $t('ui.actionMessage.deleteSuccess', [
        `${selectedIds.value.length} 项`,
      ]),
    );
    selectedIds.value = [];
    refreshGrid();
  } catch {
    message.error($t('ui.actionMessage.deleteFailed'));
  } finally {
    hideLoading.destroy();
  }
}

function onChat(row: ModelApi.ModelItem) {
  chatModalApi.setData(row).open();
}

async function onSetDefault(row: ModelApi.ModelItem) {
  try {
    await setDefaultModel(row.id);
    message.success($t('agent.modelSetDefault', { name: row.modelName }));
    refreshGrid();
  } catch {
    message.error($t('ui.actionMessage.operationFailed'));
  }
}

function onActionClick({ code, row }: OnActionClickParams<ModelApi.ModelItem>) {
  switch (code) {
    case 'chat': {
      onChat(row);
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
    case 'setDefault': {
      onSetDefault(row);
      break;
    }
  }
}

function onSelectChange(data: { records: ModelApi.ModelItem[] }) {
  selectedIds.value = data.records.map((record) => record.id);
}

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions: {
    schema: useGridFormSchema(),
    submitOnChange: true,
  },
  gridEvents: {
    checkboxAll: onSelectChange,
    checkboxChange: onSelectChange,
  },
  gridOptions: {
    columns: useColumns(onActionClick),
    height: 'auto',
    keepSource: true,
    pagerConfig: { enabled: true },
    proxyConfig: {
      ajax: {
        query: async (params, formValues) => {
          return await getModelPage(normalizeGridQuery(params, formValues));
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
    <ChatModal />
    <FormModal @success="refreshGrid" />
    <Grid :table-title="$t('system.model.list')">
      <template #toolbar-tools>
        <NPopconfirm @positive-click="onBatchDelete">
          <template #trigger>
            <NButton
              type="error"
              class="mr-2"
              :disabled="selectedIds.length === 0"
              v-access:code="['agent:model:delete']"
            >
              批量删除
            </NButton>
          </template>
          {{ $t('ui.actionMessage.confirmDelete') }}
        </NPopconfirm>
        <NButton
          type="primary"
          @click="onCreate"
          v-access:code="['agent:model:create']"
        >
          <Plus class="size-5" />
          {{ $t('ui.actionTitle.create', [$t('system.model.name')]) }}
        </NButton>
      </template>
    </Grid>
  </Page>
</template>
