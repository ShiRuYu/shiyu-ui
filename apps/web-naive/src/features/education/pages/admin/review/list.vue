<script lang="ts" setup>
import type {
  OnActionClickParams,
  VxeTableGridOptions,
} from '#/adapter/vxe-table';
import type { EducationReviewApi } from '#/features/education/api';

import { onMounted, ref } from 'vue';

import { Page, useVbenModal } from '@vben/common-ui';
import { Plus } from '@vben/icons';

import { NButton, NCard, NInputNumber, NModal, NSelect, NSpace } from 'naive-ui';

import { message } from '#/adapter/naive';
import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  completeReview,
  deleteReview,
  getReviewsByStatus,
  getStudentOptions,
} from '#/features/education/api';
import { getApiErrorMessage } from '#/features/education/model';
import { $t } from '#/locales';

import { useColumns } from './data';
import Form from './modules/form.vue';

const [FormModal, formModalApi] = useVbenModal({
  connectedComponent: Form,
  destroyOnClose: true,
});

const selectedStudentId = ref<null | number>(null);
const studentOptions = ref<Array<{ label: string; value: number }>>([]);
/** 复习状态筛选：默认待复习（0），-1 为全部。 */
const selectedStatus = ref<number>(0);
const statusOptions = [
  { label: $t('common.all'), value: -1 },
  { label: $t('education.review.statusPending'), value: 0 },
  { label: $t('education.review.statusInReview'), value: 1 },
  { label: $t('education.review.statusCompleted'), value: 2 },
  { label: $t('education.review.statusFailed'), value: 3 },
];
const reviewStatuses = [0, 1, 2, 3];
onMounted(async () => {
  studentOptions.value = (await getStudentOptions()).map((student) => ({
    label: student.name,
    value: student.id,
  }));
});

/** 一键完成改为弹窗输入实际得分（0–100）。 */
const completeOpen = ref(false);
const completingRow = ref<EducationReviewApi.ReviewTask | null>(null);
const completeScore = ref<null | number>(null);
const completing = ref(false);

function onEdit(row: EducationReviewApi.ReviewTask) {
  formModalApi.setData(row).open();
}
function onCreate() {
  formModalApi.setData({}).open();
}
function onComplete(row: EducationReviewApi.ReviewTask) {
  completingRow.value = row;
  completeScore.value = row.resultScore ?? null;
  completeOpen.value = true;
}
async function confirmComplete() {
  const row = completingRow.value;
  if (!row) return;
  if (
    completeScore.value === null ||
    completeScore.value < 0 ||
    completeScore.value > 100
  ) {
    message.error('请输入 0–100 的实际得分');
    return;
  }
  completing.value = true;
  try {
    await completeReview(row.id, {
      studentId: row.studentId,
      resultScore: completeScore.value,
    });
    message.success($t('ui.actionMessage.operationSuccess'));
    completeOpen.value = false;
    refreshGrid();
  } catch (error) {
    console.error(error);
    message.error(getApiErrorMessage(error, '完成复习失败，请重试'));
  } finally {
    completing.value = false;
  }
}
function onDelete(row: EducationReviewApi.ReviewTask) {
  const h = message.loading($t('common.deleting'), { duration: 0 });
  deleteReview(row.id)
    .then(() => {
      message.success($t('ui.actionMessage.deleteSuccess'));
      refreshGrid();
    })
    .catch((error) => {
      console.error(error);
      message.error(getApiErrorMessage(error, '删除失败，请重试'));
    })
    .finally(() => h.destroy());
}
function onActionClick({
  code,
  row,
}: OnActionClickParams<EducationReviewApi.ReviewTask>) {
  switch (code) {
    case 'complete': {
      onComplete(row);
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
  }
}
const [Grid, gridApi] = useVbenVxeGrid({
  gridOptions: {
    columns: useColumns(onActionClick),
    height: 'auto',
    keepSource: true,
    pagerConfig: { enabled: false },
    proxyConfig: {
      ajax: {
        query: async () => {
          const studentId = selectedStudentId.value;
          if (!studentId) return { items: [], total: 0 };
          const statuses =
            selectedStatus.value === -1
              ? reviewStatuses
              : [selectedStatus.value];
          const lists = await Promise.all(
            statuses.map((status) => getReviewsByStatus(studentId, status)),
          );
          const items = lists.flat();
          return { items, total: items.length };
        },
      },
    },
    toolbarConfig: {
      custom: true,
      export: false,
      refresh: true,
      search: false,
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
    <NModal v-model:show="completeOpen">
      <NCard
        class="w-[92vw] max-w-[400px]"
        title="完成复习"
        closable
        @close="completeOpen = false"
      >
        <NSpace vertical>
          <div>{{ completingRow?.knowledgeName }}</div>
          <NInputNumber
            v-model:value="completeScore"
            :min="0"
            :max="100"
            placeholder="请输入实际得分（0–100）"
            class="w-full"
          />
          <NButton
            type="primary"
            :loading="completing"
            @click="confirmComplete"
          >
            确认完成
          </NButton>
        </NSpace>
      </NCard>
    </NModal>
    <Grid :table-title="$t('education.review.title')">
      <template #toolbar-tools>
        <NSpace align="center">
          <NSelect
            v-model:value="selectedStudentId"
            :options="studentOptions"
            :placeholder="$t('education.review.selectStudent')"
            clearable
            class="w-[200px]"
            @update:value="refreshGrid"
          />
          <NSelect
            v-model:value="selectedStatus"
            :options="statusOptions"
            class="w-[140px]"
            @update:value="refreshGrid"
          />
          <NButton
            type="primary"
            @click="onCreate"
            v-access:code="['edu:review:create']"
          >
            <Plus class="size-5" />
            {{ $t('ui.actionTitle.create', [$t('education.review.title')]) }}
          </NButton>
        </NSpace>
      </template>
    </Grid>
  </Page>
</template>
