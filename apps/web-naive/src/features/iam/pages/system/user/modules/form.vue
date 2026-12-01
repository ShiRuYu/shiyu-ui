<script lang="ts" setup>
import type { SystemUserApi } from '#/features/iam/api';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { useUserStore } from '@vben/stores';

import { NButton } from 'naive-ui';

import { useVbenForm } from '#/adapter/form';
import { message } from '#/adapter/naive';
import { createUser, updateUser } from '#/features/iam/api';
import { $t } from '#/locales';

import { useSchema } from '../data';

const emit = defineEmits(['success']);
const userStore = useUserStore();
const formData = ref<SystemUserApi.SystemUser>();
const getTitle = computed(() => {
  return formData.value?.id
    ? $t('ui.actionTitle.edit', [$t('system.user.name')])
    : $t('ui.actionTitle.create', [$t('system.user.name')]);
});

const [Form, formApi] = useVbenForm({
  layout: 'vertical',
  // 编辑时角色下拉按用户自身的 tenantId 取，新增时按当前租户取（P2-11）
  schema: useSchema({
    getTenantId: () => formData.value?.tenantId ?? userStore.currentTenantId,
  }),
  showDefaultActions: false,
});

function resetForm() {
  formApi.reset();
  formApi.setValues(formData.value || {});
}

const [Modal, modalApi] = useVbenModal<SystemUserApi.SystemUser>({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (valid) {
      modalApi.lock();
      const data = await formApi.getValues();
      // 本地校验失败直接提示，不进 try（请求失败由全局错误拦截器统一弹错）。
      const tenantId = formData.value?.tenantId ?? userStore.currentTenantId;
      if (tenantId === null || tenantId === undefined) {
        message.error('无法确定当前租户，请重新登录后重试');
        modalApi.lock(false);
        return;
      }
      try {
        const submitData: SystemUserApi.UserCommand = {
          address: data.address,
          avatar: data.avatar,
          email: data.email,
          emailVerified: data.emailVerified,
          gender: data.gender,
          nickName: data.nickName,
          password: data.password,
          phone: data.phone,
          remark: data.remark,
          roleIds: data.roleIds,
          status: data.status,
          tenantId,
          username: data.username,
        };
        // 确保 status 是字符串类型
        if (submitData.status !== undefined) {
          submitData.status = String(submitData.status);
        }
        // 确保 gender 是字符串类型
        if (submitData.gender !== undefined) {
          submitData.gender = String(submitData.gender);
        }
        // 邮箱验证三态：'keep' 表示保持原值（后端 NULL=保持原值/新建默认）
        const emailVerifiedValue = data.emailVerified as string | undefined;
        submitData.emailVerified =
          emailVerifiedValue === 'true'
            ? true
            : emailVerifiedValue === 'false'
              ? false
              : null;
        // 编辑时如果没有修改 password 则删除该字段
        if (formData.value?.id && !submitData.password) {
          delete submitData.password;
        }
        let plainPassword: null | string | undefined;
        if (formData.value?.id) {
          await updateUser(formData.value.id, submitData);
        } else {
          // 新建且密码留空时后端生成随机密码并返回 plainPassword，
          // 必须经 success 事件带回列表页弹窗展示一次（P0-6）。
          const result = await createUser(submitData);
          plainPassword = result?.plainPassword;
        }
        message.success(
          formData.value?.id
            ? $t('ui.actionMessage.editSuccess', [$t('system.user.name')])
            : $t('ui.actionMessage.createSuccess', [$t('system.user.name')]),
        );
        modalApi.close();
        emit('success', plainPassword, submitData.username);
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
        formData.value = data;
        formApi.setValues({
          ...data,
          emailVerified:
            data.emailVerified === true
              ? 'true'
              : data.emailVerified === false
                ? 'false'
                : 'keep',
          gender:
            data.gender === null || data.gender === undefined
              ? '2'
              : String(data.gender),
          nickName: data.nickName ?? '',
          status:
            data.status === null || data.status === undefined
              ? '1'
              : String(data.status),
        });
      } else {
        formData.value = undefined;
        formApi.setValues({
          nickName: '',
          password: '',
          emailVerified: 'keep',
          gender: '2',
          status: '1',
        });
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
