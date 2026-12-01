<script lang="ts" setup>
import type { EducationWrongQuestionApi } from '#/features/education/api';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { NButton } from 'naive-ui';

import { useVbenForm } from '#/adapter/form';
import { message } from '#/adapter/naive';
import {
  createWrongQuestion,
  updateWrongQuestion,
} from '#/features/education/api';
import { getApiErrorMessage } from '#/features/education/model';
import { $t } from '#/locales';

import { useSchema } from '../data';

const emit = defineEmits(['success']);
const formData = ref<EducationWrongQuestionApi.WrongQuestion>();
const getTitle = computed(() =>
  formData.value?.id
    ? $t('ui.actionTitle.edit', [$t('education.wrongQuestion.name')])
    : $t('ui.actionTitle.create', [$t('education.wrongQuestion.name')]),
);
const [Form, formApi] = useVbenForm({
  layout: 'vertical',
  schema: useSchema(),
  showDefaultActions: false,
});
const [Modal, modalApi] = useVbenModal<EducationWrongQuestionApi.WrongQuestion>(
  {
    async onConfirm() {
      const { valid } = await formApi.validate();
      if (valid) {
        modalApi.lock();
        const data = await formApi.getValues();
        const command: Omit<EducationWrongQuestionApi.WrongQuestion, 'id'> =
          {
            correctTimes: data.correctTimes,
            knowledgeId: data.knowledgeId,
            questionId: data.questionId,
            studentAnswer: data.studentAnswer,
            studentId: data.studentId,
          };
        try {
          await (formData.value?.id
            ? updateWrongQuestion(formData.value.id, command)
            : createWrongQuestion(command));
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
  },
);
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
