<script lang="ts" setup>
import type { DictApi } from '#/features/iam/api';

import { computed, nextTick, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { NButton } from 'naive-ui';

import { useVbenForm } from '#/adapter/form';
import { message } from '#/adapter/naive';
import { createDict, updateDict } from '#/features/iam/api';
import { $t } from '#/locales';

import { useSchema } from '../data';

const emit = defineEmits(['success']);
const formData = ref<DictApi.DictItem>();

const getTitle = computed(() => {
  return formData.value?.id
    ? $t('ui.actionTitle.edit', [$t('system.dict.name')])
    : $t('ui.actionTitle.create', [$t('system.dict.name')]);
});

const [Form, formApi] = useVbenForm({
  layout: 'vertical',
  wrapperClass: 'grid-cols-1',
  schema: useSchema(),
  showDefaultActions: false,
});

function resetForm() {
  formApi.reset();
  formApi.setValues(formData.value || {});
}

const [Modal, modalApi] = useVbenModal<DictApi.DictItem>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (valid) {
      modalApi.lock();
      const data = await formApi.getValues();
      const submitData: Omit<DictApi.DictItem, 'id'> = {
        dictLabel: data.dictLabel,
        dictSort: data.dictSort,
        dictType: data.dictType,
        dictValue: data.dictValue,
        remark: data.remark,
        status: data.status,
      };
      if (submitData.status !== undefined) {
        submitData.status = String(submitData.status);
      }
      try {
        await (formData.value?.id
          ? updateDict(formData.value.id, submitData)
          : createDict(submitData));
        message.success(
          formData.value?.id
            ? $t('ui.actionMessage.editSuccess', [$t('system.dict.name')])
            : $t('ui.actionMessage.createSuccess', [$t('system.dict.name')]),
        );
        modalApi.close();
        emit('success');
      } catch {
        // 请求失败由全局错误拦截器统一弹错，不在这里重复弹两遍。
      } finally {
        modalApi.lock(false);
      }
    }
  },
  async onOpenChange(isOpen) {
    if (isOpen) {
      const data = modalApi.getData();
      formApi.reset();
      formData.value = data?.id ? data : undefined;
      await nextTick();
      if (data?.id) {
        formApi.setValues(data);
      }
    }
  },
});
</script>

<template>
  <Modal :title="getTitle" class="w-[92vw] max-w-[640px]">
    <Form class="mx-4" />
    <template #prepend-footer>
      <div class="flex-auto">
        <NButton type="error" @click="resetForm">
          {{ $t('common.reset') }}
        </NButton>
      </div>
    </template>
  </Modal>
</template>
