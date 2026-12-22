<script lang="ts" setup>
import { onMounted, ref } from 'vue';

import { Page } from '@vben/common-ui';

import { NButton, NCard, NDatePicker, NSelect, NSpace, NSpin } from 'naive-ui';

import { generatePlan, listTutorKnowledge } from '#/features/education';
import { $t } from '#/locales';
import { accessibleCombobox as vAccessibleCombobox } from '#/shared/directives/accessible-combobox';
import { renderSafeMarkdown } from '#/utils/markdown';

import TutorNavigation from '../TutorNavigation.vue';

const loading = ref(false);
const result = ref('');
const knowledgeId = ref<null | number>(null);
const knowledgeSelectOpen = ref(false);
const targetDate = ref<number>(Date.now() + 14 * 86_400_000);
const knowledgeOptions = ref<Array<{ label: string; value: number }>>([]);
onMounted(async () => {
  try {
    knowledgeOptions.value = (await listTutorKnowledge()).map((point) => ({
      label: point.name,
      value: point.id,
    }));
  } catch (error) {
    result.value =
      error instanceof Error
        ? error.message
        : $t('ai-tutor.featureRequestFailed');
  }
});

async function handlePlan() {
  if (!knowledgeId.value) return;
  loading.value = true;
  try {
    // 用本地时区格式化 yyyy-MM-dd，不要用 toISOString()（UTC 会让东八区上午早一天）。
    const date = new Date(targetDate.value);
    const localDate = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    const res = await generatePlan({
      knowledgeId: knowledgeId.value,
      targetDate: localDate,
    });
    result.value = res.content;
  } catch (error) {
    result.value =
      error instanceof Error
        ? error.message
        : $t('ai-tutor.featureRequestFailed');
    console.error(error);
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <Page :title="$t('page.aiTutor.planner')">
    <TutorNavigation />
    <NCard>
      <NSpace class="mb-4" wrap>
        <NSelect
          v-accessible-combobox="{
            label: $t('ai-tutor.selectTargetKnowledge'),
            expanded: knowledgeSelectOpen,
          }"
          v-model:value="knowledgeId"
          v-model:show="knowledgeSelectOpen"
          :options="knowledgeOptions"
          class="w-full sm:w-[250px]"
          :placeholder="$t('ai-tutor.selectTargetKnowledge')"
          style="width: 250px; max-width: 100%"
        />
        <NDatePicker
          v-model:value="targetDate"
          type="date"
          class="w-full sm:w-[160px]"
        />
        <NButton
          type="primary"
          :loading="loading"
          :disabled="!knowledgeId"
          @click="handlePlan"
        >
          {{ $t('ai-tutor.generatePlan') }}
        </NButton>
      </NSpace>

      <NSpin :show="loading">
        <div v-if="result" class="bg-muted rounded p-4">
          <!-- renderSafeMarkdown 先全量转义再加标签，模型输出无法注入 HTML -->
          <!-- eslint-disable vue/no-v-html -->
          <div
            class="whitespace-pre-wrap text-sm"
            v-html="renderSafeMarkdown(result)"
          ></div>
          <!-- eslint-enable vue/no-v-html -->
        </div>
        <div v-else class="py-10 text-center text-muted-foreground">
          {{ $t('ai-tutor.plannerEmptyHint') }}
        </div>
      </NSpin>
    </NCard>
  </Page>
</template>
