<script lang="ts" setup>
import type {
  EducationAdminExamApi,
  EducationExamApi,
} from '#/features/education/api';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { NButton } from 'naive-ui';

import { useVbenForm } from '#/adapter/form';
import { message } from '#/adapter/naive';
import { createAdminExam, updateAdminExam } from '#/features/education/api';
import { getApiErrorMessage } from '#/features/education/model';
import { $t } from '#/locales';

import { useSchema } from '../data';

const emit = defineEmits(['success']);
const formData = ref<EducationExamApi.Exam>();
const getTitle = computed(() =>
  formData.value?.id
    ? $t('ui.actionTitle.edit', [$t('education.exam.name')])
    : $t('ui.actionTitle.create', [$t('education.exam.name')]),
);
const [Form, formApi] = useVbenForm({
  layout: 'vertical',
  schema: useSchema(),
  showDefaultActions: false,
});
const [Modal, modalApi] = useVbenModal<EducationExamApi.Exam>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (valid) {
      modalApi.lock();
      const data = await formApi.getValues();
      // The form has no status field; the key stays undefined and is
      // dropped on the wire, exactly as the old whole-FormValues submit.
      const command: Omit<EducationAdminExamApi.Exam, 'id'> = {
        durationMin: data.durationMin,
        endTime: data.endTime,
        grade: data.grade,
        name: data.name,
        startTime: data.startTime,
        status: data.status,
        subjectCode: data.subjectCode,
        teacherId: data.teacherId,
        totalScore: data.totalScore,
        type: data.type,
      };
      try {
        await (formData.value?.id
          ? updateAdminExam(formData.value.id, command)
          : createAdminExam(command));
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
