<script lang="ts" setup>
import type { DataTableColumns } from 'naive-ui';

import { computed, h, onMounted, ref, watch } from 'vue';
import { RouterView, useRoute, useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';
import { useAccessStore } from '@vben/stores';

import {
  NButton,
  NDataTable,
  NPagination,
  NSelect,
  NSpace,
  NTabPane,
  NTabs,
  NTag,
} from 'naive-ui';

import { message } from '#/adapter/naive';
import {
  type EducationQuestionApi,
  getCurrentStudent,
  getPracticeQuestions,
  getSubjectOptions,
  getWrongPracticeQuestions,
} from '#/features/education';
import { EducationAdminQuestionPage as AdminQuestionList } from '#/features/education';
import { $t } from '#/locales';

const accessStore = useAccessStore();
const router = useRouter();
const route = useRoute();
// 子路由（详情/考试等）挂在本页下，命中子路由时只渲染子页。
const isChildRoute = computed(() => route.name !== 'EducationPractice');
const loading = ref(false);
const questions = ref<EducationQuestionApi.PracticeQuestion[]>([]);
const wrongQuestions = ref<EducationQuestionApi.WrongPracticeQuestion[]>([]);
const activeTab = ref('student');
const adminPermission = accessStore.accessCodes.includes('edu:question:list');

const filterSubject = ref('');
const subjectOptions = ref<Array<{ label: string; value: string }>>([]);
const grade = ref<null | number>(null);
const loadFailed = ref(false);
const wrongLoadFailed = ref(false);
const pageNum = ref(1);
const pageSize = 10;
const pageCount = computed(() =>
  Math.max(1, Math.ceil(questions.value.length / pageSize)),
);
const pagedQuestions = computed(() =>
  questions.value.slice(
    (pageNum.value - 1) * pageSize,
    pageNum.value * pageSize,
  ),
);

const columns: DataTableColumns<EducationQuestionApi.PracticeQuestion> = [
  { title: 'ID', key: 'id', width: 60 },
  {
    title: '题型',
    key: 'type',
    width: 80,
    render(row) {
      const typeMap: Record<string, string> = {
        CHOICE: '选择',
        FILL: '填空',
        SOLVE: '解答',
        JUDGE: '判断',
        ESSAY: '作文',
        EXPERIMENT: '实验',
      };
      return h(
        NTag,
        { type: 'info', size: 'small' },
        () => typeMap[row.type] || row.type,
      );
    },
  },
  { title: '题目', key: 'title', minWidth: 300, ellipsis: { tooltip: true } },
  {
    title: '操作',
    key: 'action',
    width: 100,
    render(row) {
      return h(
        NButton,
        { size: 'small', type: 'primary', onClick: () => startPractice(row) },
        () => '开始练习',
      );
    },
  },
];

const wrongColumns: DataTableColumns<EducationQuestionApi.WrongPracticeQuestion> =
  [
    { title: '题目', key: 'title', minWidth: 260 },
    { title: '上次答案', key: 'lastAnswer', width: 100 },
    { title: '连续答对', key: 'correctTimes', width: 100 },
    {
      title: '操作',
      key: 'action',
      width: 110,
      render(row) {
        return h(
          NButton,
          {
            size: 'small',
            onClick: () =>
              router.push(
                `/education-center/practice/questions/${row.questionId}`,
              ),
          },
          () => '继续练习',
        );
      },
    },
  ];

async function loadQuestions(options?: { preservePage?: boolean }) {
  loading.value = true;
  loadFailed.value = false;
  try {
    if (!filterSubject.value) {
      message.error('请先选择学科');
      return;
    }
    if (grade.value === null) {
      const student = await getCurrentStudent();
      grade.value = student?.grade ?? null;
    }
    if (grade.value === null) throw new Error('当前账号未关联学生档案');
    if (!options?.preservePage) pageNum.value = 1;
    questions.value = await getPracticeQuestions(
      filterSubject.value,
      grade.value,
    );
  } catch (error) {
    console.error('Failed to load questions:', error);
    loadFailed.value = true;
    message.error(
      error instanceof Error && error.message === '当前账号未关联学生档案'
        ? '当前账号未关联学生档案'
        : '题目加载失败，请重试',
    );
  } finally {
    loading.value = false;
  }
}

function startPractice(row: EducationQuestionApi.PracticeQuestion) {
  router.push({
    path: `/education-center/practice/questions/${row.id}`,
  });
}

function questionRowKey(row: EducationQuestionApi.PracticeQuestion) {
  return row.id;
}

function wrongRowKey(row: EducationQuestionApi.WrongPracticeQuestion) {
  return row.id;
}

onMounted(async () => {
  try {
    subjectOptions.value = (await getSubjectOptions()).map((subject) => ({
      label: subject.name,
      value: subject.code,
    }));
    if (!filterSubject.value && subjectOptions.value.length > 0) {
      filterSubject.value = subjectOptions.value[0]?.value ?? '';
    }
  } catch (error) {
    console.error('Failed to load subjects:', error);
    message.error('学科列表加载失败');
  }
  await loadQuestions();
});

async function loadWrongQuestions() {
  wrongLoadFailed.value = false;
  try {
    wrongQuestions.value = await getWrongPracticeQuestions();
  } catch (error) {
    console.error('Failed to load wrong questions:', error);
    wrongLoadFailed.value = true;
    message.error('错题加载失败，请重试');
  }
}

watch(activeTab, async (tab) => {
  if (tab === 'wrong') await loadWrongQuestions();
});

// 题目练习是本页的子路由：进入子页时本页不卸载、onMounted 不重跑，
// activeTab 也未变化，所以提交答对后返回列表时错题的连续答对等统计
// 仍是旧数据。子路由返回列表时主动重新拉取，无需刷新整页。
watch(isChildRoute, async (isChild, wasChild) => {
  if (isChild || !wasChild) return;
  if (filterSubject.value) await loadQuestions({ preservePage: true });
  if (activeTab.value === 'wrong') await loadWrongQuestions();
});
</script>

<template>
  <RouterView v-if="isChildRoute" />
  <Page v-else>
    <NTabs v-model:value="activeTab" type="line" animated>
      <!-- 学生端：题库练习 -->
      <NTabPane name="student" :tab="$t('page.practice.question')">
        <NSpace class="mb-4" justify="end">
          <NSelect
            v-model:value="filterSubject"
            :options="subjectOptions"
            placeholder="请选择学科"
            style="width: 180px"
            @update:value="() => loadQuestions()"
          />
          <NButton @click="() => loadQuestions()">筛选</NButton>
        </NSpace>
        <NDataTable
          :columns="columns"
          :data="pagedQuestions"
          :loading="loading"
          striped
          :row-key="questionRowKey"
        />
        <div
          v-if="!loading && questions.length === 0"
          class="py-10 text-center text-gray-400"
        >
          {{ loadFailed ? '题目加载失败，请重试' : '暂无题目' }}
        </div>
        <NPagination
          v-if="questions.length > pageSize"
          v-model:page="pageNum"
          :page-count="pageCount"
          :page-size="pageSize"
          :item-count="questions.length"
          class="mt-4"
        />
      </NTabPane>

      <NTabPane name="wrong" tab="我的错题">
        <div
          v-if="wrongLoadFailed && wrongQuestions.length === 0"
          class="py-10 text-center text-gray-400"
        >
          错题加载失败，请重试
        </div>
        <NDataTable
          :columns="wrongColumns"
          :data="wrongQuestions"
          :row-key="wrongRowKey"
          striped
        />
      </NTabPane>

      <!-- 管理端：题库管理 -->
      <NTabPane
        v-if="adminPermission"
        name="admin"
        :tab="$t('page.eduAdmin.question')"
      >
        <AdminQuestionList />
      </NTabPane>
    </NTabs>
  </Page>
</template>
