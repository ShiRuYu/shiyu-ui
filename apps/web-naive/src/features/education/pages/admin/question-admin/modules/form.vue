<script lang="ts" setup>
import type { EducationQuestionApi } from '#/features/education/api';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { NButton } from 'naive-ui';

import { useVbenForm } from '#/adapter/form';
import { message } from '#/adapter/naive';
import { createQuestion, updateQuestion } from '#/features/education/api';
import { getApiErrorMessage } from '#/features/education/model';
import { $t } from '#/locales';

import { useSchema } from '../data';

/**
 * 选项/答案交叉校验（后端在组卷/开考时才按此口径解析，表单提前拦截）：
 * - options 非空时须为 2–26 项非空字符串的 JSON 数组；
 * - CHOICE 题 options 必填，answer 须为单个大写字母且在选项范围内。
 */
function validateOptionsAndAnswer(data: {
  answer?: string;
  options?: string;
  type?: string;
}): null | string {
  const text = (data.options || '').trim();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      return '选项不是合法 JSON';
    }
    if (
      !Array.isArray(parsed) ||
      parsed.length < 2 ||
      parsed.length > 26 ||
      parsed.some((item) => typeof item !== 'string' || !item.trim())
    ) {
      return '选项须为 2–26 项非空字符串的 JSON 数组';
    }
  }
  if (data.type === 'CHOICE') {
    if (!Array.isArray(parsed)) return '选择题必须填写选项（2–26 项 JSON 数组）';
    if (!/^[A-Z]$/.test(data.answer || '')) {
      return '选择题答案须为单个大写字母';
    }
    if ((data.answer as string).charCodeAt(0) - 65 >= parsed.length) {
      return '答案超出选项范围';
    }
  }
  return null;
}

const emit = defineEmits(['success']);
const formData = ref<EducationQuestionApi.Question>();
const getTitle = computed(() =>
  formData.value?.id
    ? $t('ui.actionTitle.edit', [$t('education.question.name')])
    : $t('ui.actionTitle.create', [$t('education.question.name')]),
);
const [Form, formApi] = useVbenForm({
  layout: 'vertical',
  schema: useSchema(),
  showDefaultActions: false,
});
const [Modal, modalApi] = useVbenModal<EducationQuestionApi.Question>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (valid) {
      const data = await formApi.getValues();
      const validationError = validateOptionsAndAnswer(data);
      if (validationError) {
        message.error(validationError);
        return;
      }
      modalApi.lock();
      const command: Omit<EducationQuestionApi.Question, 'id'> = {
        abilityDimension: data.abilityDimension,
        analysis: data.analysis,
        answer: data.answer,
        code: data.code,
        difficulty: data.difficulty,
        grade: data.grade,
        options: data.options,
        purpose: data.purpose,
        subjectCode: data.subjectCode,
        tags: data.tags,
        title: data.title,
        type: data.type,
      };
      try {
        await (formData.value?.id
          ? updateQuestion(formData.value.id, command)
          : createQuestion(command));
        message.success($t('ui.actionMessage.operationSuccess'));
        modalApi.close();
        emit('success');
      } catch (error) {
        console.error(error);
        message.error(getApiErrorMessage(error, '保存失败，请重试'));
      } finally {
        modalApi.lock(false);
      }
    }
  },
  onOpenChange(isOpen) {
    if (isOpen) {
      const data = modalApi.getData();
      formApi.reset();
      formData.value = data?.id ? data : undefined;
      if (data?.id) formApi.setValues(data);
    }
  },
});
</script>
<template>
  <Modal :title="getTitle" class="w-[92vw] max-w-[640px]">
    <Form class="mx-4" />
    <template #prepend-footer>
      <div class="flex-auto">
        <NButton type="error" @click="formApi.reset()">
          {{ $t('common.reset') }}
        </NButton>
      </div>
    </template>
  </Modal>
</template>
