<script lang="ts" setup>
import type { EducationCourseApi } from '#/features/education/api';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { NButton } from 'naive-ui';

import { useVbenForm } from '#/adapter/form';
import { message } from '#/adapter/naive';
import { createCourse, updateCourse } from '#/features/education/api';
import { getApiErrorMessage } from '#/features/education/model';
import { $t } from '#/locales';

import { useSchema } from '../data';

const emit = defineEmits(['success']);
const formData = ref<EducationCourseApi.Course>();
const getTitle = computed(() =>
  formData.value?.id
    ? $t('ui.actionTitle.edit', [$t('education.course.name')])
    : $t('ui.actionTitle.create', [$t('education.course.name')]),
);
const [Form, formApi] = useVbenForm({
  layout: 'vertical',
  schema: useSchema(),
  showDefaultActions: false,
});
const [Modal, modalApi] = useVbenModal<EducationCourseApi.Course>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (valid) {
      modalApi.lock();
      const data = await formApi.getValues();
      // The form has no status field; the key stays undefined and is
      // dropped on the wire, exactly as the old whole-FormValues submit.
      const command: Omit<EducationCourseApi.Course, 'id'> = {
        coverUrl: data.coverUrl,
        description: data.description,
        grade: data.grade,
        name: data.name,
        status: data.status,
        subjectCode: data.subjectCode,
        teacherId: data.teacherId,
        textbookId: data.textbookId,
        totalHours: data.totalHours,
      };
      try {
        await (formData.value?.id
          ? updateCourse(formData.value.id, command)
          : createCourse(command));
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
