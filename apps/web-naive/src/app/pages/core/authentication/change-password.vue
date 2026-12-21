<script lang="ts" setup>
import type { VbenFormSchema } from '#/adapter/form';

import { computed } from 'vue';
import { useRouter } from 'vue-router';

import { ProfilePasswordSetting, z } from '@vben/common-ui';
import { preferences } from '@vben/preferences';
import { useUserStore } from '@vben/stores';

import { message } from '#/adapter/naive';
import { changePassword, getUserInfoApi } from '#/features/iam';
import { useAuthStore } from '#/store';
import { setMustChangePassword } from '#/store/must-change-password';

defineOptions({ name: 'ChangePassword' });

const router = useRouter();
const userStore = useUserStore();
const authStore = useAuthStore();

/** 与后端 PasswordStrengthValidator 一致：≥8 位且同时含字母和数字。 */
const PASSWORD_STRENGTH_MESSAGE =
  '密码长度至少 8 位，且必须同时包含字母和数字';

const formSchema = computed((): VbenFormSchema[] => [
  {
    fieldName: 'oldPassword',
    label: '当前密码',
    component: 'VbenInputPassword',
    componentProps: { placeholder: '请输入当前密码' },
    rules: z.string().min(1, { message: '请输入当前密码' }),
  },
  {
    fieldName: 'newPassword',
    label: '新密码',
    component: 'VbenInputPassword',
    componentProps: {
      passwordStrength: true,
      placeholder: '请输入新密码',
    },
    rules: z
      .string()
      .min(8, { message: PASSWORD_STRENGTH_MESSAGE })
      .refine((value) => /[A-Za-z]/.test(value) && /\d/.test(value), {
        message: PASSWORD_STRENGTH_MESSAGE,
      }),
  },
  {
    fieldName: 'confirmPassword',
    label: '确认密码',
    component: 'VbenInputPassword',
    componentProps: { placeholder: '请再次输入新密码' },
    dependencies: {
      resolve({ values }) {
        const { newPassword } = values;
        return {
          rules: z
            .string({ error: '请再次输入新密码' })
            .min(1, { message: '请再次输入新密码' })
            .refine((value) => value === newPassword, {
              message: '两次输入的密码不一致',
            }),
        };
      },
      triggerFields: ['newPassword'],
    },
  },
]);

async function handleSubmit(values: Record<string, any>) {
  try {
    const userInfo = userStore.userInfo ?? (await getUserInfoApi());
    const userId = Number(userInfo.userId);
    if (!Number.isInteger(userId) || userId <= 0) {
      message.error('获取用户信息失败');
      return;
    }
    await changePassword(userId, values.oldPassword, values.newPassword);
    setMustChangePassword(false);
    message.success('密码修改成功');
    await router.replace(
      userInfo.homePath || preferences.app.defaultHomePath,
    );
  } catch (error: any) {
    message.error(error?.response?.message ?? error?.message ?? '密码修改失败');
  }
}
</script>

<template>
  <div>
    <p class="mb-4 text-sm text-muted-foreground">
      当前仍在使用初始密码，修改后才能进入系统。
    </p>
    <ProfilePasswordSetting
      class="w-full"
      :form-schema="formSchema"
      @submit="handleSubmit"
    />
    <button
      class="vben-link mt-4 w-full text-center text-sm"
      type="button"
      @click="authStore.logout()"
    >
      退出登录
    </button>
  </div>
</template>
