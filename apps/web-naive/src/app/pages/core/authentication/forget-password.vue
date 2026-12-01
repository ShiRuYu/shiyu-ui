<script lang="ts" setup>
import type { VbenFormSchema } from '@vben/common-ui';
import type { Recordable } from '@vben/types';

import { computed, h, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import { AuthenticationForgetPassword, z } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { message } from '#/adapter/naive';
import {
  captchaApi,
  forgetPasswordApi,
  sendVerificationCodeApi,
} from '#/features/iam';

defineOptions({ name: 'ForgetPassword' });

const router = useRouter();
const loading = ref(false);
const EMAIL_CODE_LENGTH = 6;
/** 与后端 PasswordStrengthValidator 一致：≥8 位且同时含字母和数字。 */
const PASSWORD_STRENGTH_MESSAGE =
  '密码长度至少 8 位，且必须同时包含字母和数字';
const passwordStrengthRule = z
  .string()
  .min(8, { message: PASSWORD_STRENGTH_MESSAGE })
  .refine((value) => /[A-Za-z]/.test(value) && /\d/.test(value), {
    message: PASSWORD_STRENGTH_MESSAGE,
  });

/** 第 1 步：邮箱 + 图形验证码；第 2 步：邮箱验证码 + 新密码。 */
const step = ref(1);
/** 第 1 步确认的邮箱，第 2 步提交时随表单一起发给后端。 */
const email = ref('');
/** 图形验证码 key：第 1 步签发邮箱验证码时用，第 2 步提交时原样带上
 *（后端 ForgetPasswordRequest.captchaKey 为 @NotBlank；找回流程本身
 * 不再重复校验图形码，人机校验只在签发验证码时做一次）。 */
const captchaKey = ref('');
/** 图形验证码图片（data URI）。后端 CaptchaVO.image 是原始 SVG 字符串。 */
const captchaImage = ref('');
const forgetPasswordRef = ref<{ getFormApi: () => any } | null>(null);

function toCaptchaImageSrc(image: string) {
  if (!image) return '';
  if (image.startsWith('data:')) return image;
  if (image.trimStart().startsWith('<')) {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(image)}`;
  }
  return `data:image/svg+xml;base64,${image}`;
}

async function refreshCaptcha() {
  try {
    const captcha = await captchaApi();
    captchaKey.value = captcha.key;
    captchaImage.value = toCaptchaImageSrc(captcha.image);
  } catch {
    captchaKey.value = '';
    captchaImage.value = '';
    message.error('图形验证码加载失败，请刷新重试');
  }
}

function captchaSuffix() {
  if (!captchaImage.value) {
    return h('span', { class: 'text-xs text-muted-foreground' }, '加载中…');
  }
  return h('img', {
    alt: '图形验证码，点击刷新',
    class: 'h-10 w-24 cursor-pointer rounded border object-cover',
    onClick: () => void refreshCaptcha(),
    src: captchaImage.value,
    title: '点击刷新验证码',
  });
}

onMounted(() => void refreshCaptcha());

const formSchema = computed((): VbenFormSchema[] => {
  if (step.value === 1) {
    return [
      {
        component: 'VbenInput',
        componentProps: {
          placeholder: 'example@example.com',
        },
        fieldName: 'email',
        label: $t('authentication.email'),
        rules: z
          .string()
          .min(1, { message: $t('authentication.emailTip') })
          .email($t('authentication.emailValidErrorTip')),
      },
      {
        component: 'VbenInput',
        componentProps: {
          placeholder: '请输入图形验证码',
        },
        fieldName: 'captcha',
        label: '图形验证码',
        rules: z.string().min(1, { message: '请输入图形验证码' }),
        suffix: () => captchaSuffix(),
      },
    ];
  }
  return [
    {
      // 不用 VbenPinInput：它自带发送按钮，第 2 步没有可用的重发接线
      //（重发要先过一张新的图形验证码），空按钮会误导用户。
      component: 'VbenInput',
      componentProps: {
        maxlength: EMAIL_CODE_LENGTH,
        placeholder: $t('authentication.code'),
      },
      fieldName: 'code',
      label: '邮箱验证码',
      rules: z.string().length(EMAIL_CODE_LENGTH, {
        message: $t('authentication.codeTip', [EMAIL_CODE_LENGTH]),
      }),
    },
    {
      component: 'VbenInputPassword',
      componentProps: {
        passwordStrength: true,
        placeholder: '请输入新密码',
      },
      fieldName: 'newPassword',
      label: '新密码',
      renderComponentContent() {
        return {
          strengthText: () => $t('authentication.passwordStrength'),
        };
      },
      rules: passwordStrengthRule,
    },
    {
      component: 'VbenInputPassword',
      componentProps: {
        placeholder: $t('authentication.confirmPassword'),
      },
      dependencies: {
        resolve({ values }) {
          const { newPassword } = values;
          return {
            rules: z
              .string({ error: $t('authentication.passwordTip') })
              .min(1, { message: $t('authentication.passwordTip') })
              .refine((value) => value === newPassword, {
                message: $t('authentication.confirmPasswordTip'),
              }),
          };
        },
        triggerFields: ['newPassword'],
      },
      fieldName: 'confirmPassword',
      label: $t('authentication.confirmPassword'),
    },
  ];
});

async function handleSubmit(value: Recordable<any>) {
  loading.value = true;
  try {
    if (step.value === 1) {
      if (!captchaKey.value) {
        message.warning('图形验证码未加载，请刷新重试');
        return;
      }
      await sendVerificationCodeApi({
        captchaCode: value.captcha,
        captchaKey: captchaKey.value,
        channel: 'EMAIL',
        recipient: value.email,
      });
      email.value = value.email;
      message.success('邮箱验证码已发送，请查收');
      step.value = 2;
      return;
    }
    // 只发后端 ForgetPasswordRequest 的四个字段：confirmPassword 不发。
    await forgetPasswordApi({
      captchaKey: captchaKey.value,
      code: value.code,
      email: email.value,
      newPassword: value.newPassword,
    });
    message.success('密码重置成功，请使用新密码登录');
    await router.push('/auth/login');
  } catch {
    if (step.value === 1) {
      // 图形验证码校验通过即销毁，失败后刷新一张新的。
      await refreshCaptcha();
      forgetPasswordRef.value?.getFormApi().setFieldValue('captcha', '');
    }
  } finally {
    loading.value = false;
  }
}

async function backToStep1() {
  step.value = 1;
  await refreshCaptcha();
}
</script>

<template>
  <AuthenticationForgetPassword
    ref="forgetPasswordRef"
    :form-schema="formSchema"
    :loading="loading"
    :submit-button-text="step === 1 ? '发送邮箱验证码' : '重置密码'"
    @submit="handleSubmit"
  />
  <button
    v-if="step === 2"
    class="vben-link mt-4 w-full text-center text-sm"
    type="button"
    @click="backToStep1"
  >
    验证码过期或收不到？返回上一步重新发送
  </button>
</template>
