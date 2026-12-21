<script lang="ts" setup>
import type { EducationCourseApi } from '#/features/education';

import { computed, onMounted, ref } from 'vue';
import { RouterView, useRoute, useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';
import { useAccessStore } from '@vben/stores';

import {
  NButton,
  NCard,
  NGi,
  NGrid,
  NInput,
  NInputNumber,
  NPagination,
  NSpace,
  NTabPane,
  NTabs,
  NTag,
} from 'naive-ui';

import { getStudentCourseList } from '#/features/education';
import { EducationAdminCoursePage as AdminCourseList } from '#/features/education';
import { $t } from '#/locales';

const accessStore = useAccessStore();
const router = useRouter();
const route = useRoute();
// 子路由（详情/考试等）挂在本页下，命中子路由时只渲染子页。
const isChildRoute = computed(() => route.name !== 'EducationLearning');
const loading = ref(false);
const courses = ref<EducationCourseApi.Course[]>([]);
const pageNum = ref(1);
const pageSize = 12;
const total = ref(0);
const pageCount = computed(() =>
  Math.max(1, Math.ceil(total.value / pageSize)),
);
const activeTab = ref('student');
const adminPermission = accessStore.accessCodes.includes('edu:course:list');

const filterSubject = ref('');
const filterGrade = ref<null | number>(null);

async function loadCourses() {
  loading.value = true;
  try {
    const result = await getStudentCourseList(
      pageNum.value,
      pageSize,
      filterSubject.value.trim(),
      filterGrade.value ?? undefined,
    );
    courses.value = result.items;
    total.value = result.total;
  } catch (error) {
    console.error('Failed to load courses:', error);
  } finally {
    loading.value = false;
  }
}

function goToCourse(course: EducationCourseApi.Course) {
  router.push({
    path: `/education-center/learning/course/${course.id}`,
  });
}

function applyFilters() {
  pageNum.value = 1;
  loadCourses();
}

function changePage(page: number) {
  pageNum.value = page;
  loadCourses();
}

onMounted(() => {
  loadCourses();
});
</script>

<template>
  <RouterView v-if="isChildRoute" />
  <Page v-else>
    <NTabs v-model:value="activeTab" type="line" animated>
      <!-- 学生端：课程浏览 -->
      <NTabPane name="student" :tab="$t('page.learning.course')">
        <NSpace class="mb-4" justify="end">
          <NInput
            v-model:value="filterSubject"
            placeholder="学科编码，如 MATH"
            clearable
            style="width: 150px"
            @keyup.enter="applyFilters"
          />
          <NInputNumber
            v-model:value="filterGrade"
            :placeholder="$t('education.course.grade')"
            clearable
            style="width: 120px"
            @update:value="applyFilters"
          />
          <NButton @click="applyFilters">筛选</NButton>
        </NSpace>

        <NGrid cols="1 s:2 m:3 l:4" :x-gap="16" :y-gap="16" responsive="screen">
          <NGi v-for="course in courses" :key="course.id">
            <NCard
              hoverable
              class="cursor-pointer focus-visible:outline focus-visible:outline-2"
              role="link"
              tabindex="0"
              @click="goToCourse(course)"
              @keydown.enter.prevent="goToCourse(course)"
              @keydown.space.prevent="goToCourse(course)"
            >
              <template #cover>
                <div
                  v-if="course.coverUrl"
                  class="h-40 w-full bg-cover bg-center"
                  :style="{ backgroundImage: `url(${course.coverUrl})` }"
                ></div>
                <div
                  v-else
                  class="flex h-40 w-full items-center justify-center bg-gray-100"
                >
                  <span class="text-4xl text-gray-300">📚</span>
                </div>
              </template>
              <template #header>
                <span class="line-clamp-1 text-base font-medium">{{
                  course.name
                }}</span>
              </template>
              <template #header-extra>
                <NTag :bordered="false" size="small" type="info">
                  {{ course.subjectCode }}
                </NTag>
              </template>
              <div
                class="flex items-center justify-between text-sm text-gray-500"
              >
                <span
                  >{{ $t('education.course.grade') }}: {{ course.grade }}</span
                >
                <span
                  >{{ $t('education.course.totalHours') }}:
                  {{ course.totalHours }}</span
                >
              </div>
              <div
                v-if="course.description"
                class="mt-2 line-clamp-2 text-sm text-gray-400"
              >
                {{ course.description }}
              </div>
            </NCard>
          </NGi>
        </NGrid>

        <div
          v-if="!loading && courses.length === 0"
          class="py-20 text-center text-gray-400"
        >
          {{ $t('common.noData') }}
        </div>
        <NPagination
          v-if="total > pageSize"
          class="mt-4"
          :page="pageNum"
          :page-count="pageCount"
          @update:page="changePage"
        />
      </NTabPane>

      <!-- 管理端：课程管理 -->
      <NTabPane
        v-if="adminPermission"
        name="admin"
        :tab="$t('page.eduAdmin.course')"
      >
        <AdminCourseList />
      </NTabPane>
    </NTabs>
  </Page>
</template>
