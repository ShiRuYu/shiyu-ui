<script lang="ts" setup>
import type { SystemMenuApi } from '#/features/iam/api';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { NButton } from 'naive-ui';

import { useVbenForm } from '#/adapter/form';
import { message } from '#/adapter/naive';
import { createMenu, updateMenu } from '#/features/iam/api';
import { $t } from '#/locales';

import { useSchema } from '../data';

const emit = defineEmits(['success']);
const formData = ref<SystemMenuApi.SystemMenu>();
const getTitle = computed(() => {
  return formData.value?.id
    ? $t('ui.actionTitle.edit', [$t('system.menu.name')])
    : $t('ui.actionTitle.create', [$t('system.menu.name')]);
});

const [Form, formApi] = useVbenForm({
  layout: 'vertical',
  schema: useSchema(),
  showDefaultActions: false,
});

function resetForm() {
  formApi.reset();
  formApi.setValues(formData.value || {});
}

const [Modal, modalApi] = useVbenModal<SystemMenuApi.SystemMenu>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (valid) {
      modalApi.lock();
      const data = await formApi.getValues();
      // 处理 pid 为 0 或 null 的情况
      const submitData: SystemMenuApi.MenuCommand = {
        code: data.code,
        component: data.component,
        description: data.description,
        layout: data.layout,
        meta: data.meta,
        method: data.method,
        name: data.name,
        order: data.order,
        path: data.path,
        pid: !data.pid || data.pid === 0 ? undefined : data.pid,
        show: data.show,
        status: data.status,
        type: data.type,
      };
      try {
        await (formData.value?.id
          ? updateMenu(formData.value.id, submitData)
          : createMenu(submitData));
        message.success(
          formData.value?.id
            ? $t('ui.actionMessage.editSuccess', [$t('system.menu.name')])
            : $t('ui.actionMessage.createSuccess', [$t('system.menu.name')]),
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
  onOpenChange(isOpen) {
    if (isOpen) {
      const data = modalApi.getData();
      formApi.reset();
      if (data) {
        // 先复制再改：不要直接改表格行对象本身（会污染列表数据）。
        // 处理 pid 为 0 的情况（number 类型）
        formData.value = {
          ...data,
          pid: data.pid === 0 ? undefined : data.pid,
        };
        formApi.setValues(formData.value);
      } else {
        // 新建：清空上一次编辑的残留值，回到 schema 默认值。
        formData.value = undefined;
      }
    }
  },
});
</script>

<template>
  <Modal :title="getTitle">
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
