<script lang="ts" setup>
import type { EducationSubjectApi } from '#/features/education/api';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { NButton } from 'naive-ui';

import { useVbenForm } from '#/adapter/form';
import { message } from '#/adapter/naive';
import { createSubject, updateSubject } from '#/features/education/api';
import { getApiErrorMessage } from '#/features/education/model';
import { $t } from '#/locales';

import { useSchema } from '../data';

const emit = defineEmits(['success']);
const formData = ref<EducationSubjectApi.Subject>();
const getTitle = computed(() =>
  formData.value?.id
    ? $t('ui.actionTitle.edit', [$t('education.subject.name')])
    : $t('ui.actionTitle.create', [$t('education.subject.name')]),
);
const [Form, formApi] = useVbenForm({
  layout: 'vertical',
  schema: useSchema(),
  showDefaultActions: false,
});
const [Modal, modalApi] = useVbenModal<EducationSubjectApi.Subject>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (valid) {
      modalApi.lock();
      const data = await formApi.getValues();
      const command: Omit<EducationSubjectApi.Subject, 'id'> = {
        code: data.code,
        gradeLevel: data.gradeLevel,
        icon: data.icon,
        name: data.name,
        sortOrder: data.sortOrder,
      };
      try {
        await (formData.value?.id
          ? updateSubject(formData.value.id, command)
          : createSubject(command));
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
