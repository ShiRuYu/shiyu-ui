<script lang="ts" setup>
import type { VbenFormSchema } from '@vben/common-ui';
import type { Recordable } from '@vben/types';

import { computed, h, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import { AuthenticationRegister, z } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { message } from '#/adapter/naive';
import {
  captchaApi,
  registerApi,
  registerOptionsApi,
  sendVerificationCodeApi,
} from '#/features/iam';

defineOptions({ name: 'Register' });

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

/** 图形验证码 key：提交注册时随 captcha 一起发给后端，不进表单。 */
const captchaKey = ref('');
/** 图形验证码图片（data URI）。后端 CaptchaVO.image 是原始 SVG 字符串。 */
const captchaImage = ref('');
const registerRef = ref<{ getFormApi: () => any } | null>(null);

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
    class: 'h-10 w-[120px] shrink-0 cursor-pointer rounded border object-contain',
    onClick: () => void refreshCaptcha(),
    src: captchaImage.value,
    title: '点击刷新验证码',
  });
}

const emailVerificationRequired = ref(true);
onMounted(async () => {
  void refreshCaptcha();
  try {
    const options = await registerOptionsApi();
    emailVerificationRequired.value = options.emailVerificationRequired;
  } catch {
    // 探不到选项时保持严格模式（展示邮箱验证码）。
  }
});

const formSchema = computed((): VbenFormSchema[] => {
  const fields: VbenFormSchema[] = [
    {
      component: 'VbenInput',
      componentProps: {
        placeholder: $t('authentication.usernameTip'),
      },
      fieldName: 'username',
      label: $t('authentication.username'),
      rules: z.string().min(1, { message: $t('authentication.usernameTip') }),
    },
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
      component: 'VbenInputPassword',
      componentProps: {
        passwordStrength: true,
        placeholder: $t('authentication.password'),
      },
      fieldName: 'password',
      label: $t('authentication.password'),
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
          const { password } = values;
          return {
            rules: z
              .string({ error: $t('authentication.passwordTip') })
              .min(1, { message: $t('authentication.passwordTip') })
              .refine((value) => value === password, {
                message: $t('authentication.confirmPasswordTip'),
              }),
          };
        },
        triggerFields: ['password'],
      },
      fieldName: 'confirmPassword',
      label: $t('authentication.confirmPassword'),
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
    {
      component: 'VbenPinInput',
      componentProps: {
        codeLength: EMAIL_CODE_LENGTH,
        createText: (countdown: number) => {
          const text =
            countdown > 0
              ? $t('authentication.sendText', [countdown])
              : $t('authentication.sendCode');
          return text;
        },
        handleSendCode: async () => {
          const values = await registerRef.value
            ?.getFormApi()
            .getValues();
          const email = values?.email as string | undefined;
          const captcha = values?.captcha as string | undefined;
          if (!email || !captcha) {
            message.warning('请先填写邮箱和图形验证码');
            throw new Error('email and captcha are required');
          }
          if (!captchaKey.value) {
            message.warning('图形验证码未加载，请刷新重试');
            throw new Error('captchaKey is empty');
          }
          try {
            await sendVerificationCodeApi({
              captchaCode: captcha,
              captchaKey: captchaKey.value,
              channel: 'EMAIL',
              recipient: email,
            });
            message.success('邮箱验证码已发送，请查收');
          } catch (error) {
            // 图形验证码校验通过即销毁，失败后刷新一张新的，避免旧 key 残留。
            await refreshCaptcha();
            registerRef.value
              ?.getFormApi()
              .setFieldValue('captcha', '');
            throw error;
          }
        },
        placeholder: $t('authentication.code'),
      },
      fieldName: 'emailCode',
      label: '邮箱验证码',
      rules: z.string().length(EMAIL_CODE_LENGTH, {
        message: $t('authentication.codeTip', [EMAIL_CODE_LENGTH]),
      }),
    },
    {
      component: 'VbenCheckbox',
      fieldName: 'agreePolicy',
      renderComponentContent: () => ({
        default: () =>
          h('span', [
            $t('authentication.agree'),
            h(
              'a',
              {
                class: 'vben-link ml-1 cursor-pointer',
                href: '#',
                onClick: (e: Event) => {
                  e.preventDefault();
                  e.stopPropagation();
                  message.info('隐私政策与服务条款：注册即表示同意平台服务条款与隐私政策。');
                },
              },
              `${$t('authentication.privacyPolicy')} & ${$t('authentication.terms')}`,
            ),
          ]),
      }),
      rules: z.boolean().refine((value) => !!value, {
        message: $t('authentication.agreeTip'),
      }),
    },
  ];
  return emailVerificationRequired.value
    ? fields
    : fields.filter(
        (field) => field.fieldName !== 'email' && field.fieldName !== 'emailCode',
      );
});

async function handleSubmit(value: Recordable<any>) {
  loading.value = true;
  try {
    // 只发后端 LoginRequest（注册复用）的字段：confirmPassword / agreePolicy 不发。
    await registerApi({
      captcha: value.captcha,
      captchaKey: captchaKey.value,
      email: value.email,
      emailCode: value.emailCode,
      password: value.password,
      username: value.username,
    });
    message.success('注册成功，请登录');
    await router.push('/auth/login');
  } catch {
    // 图形验证码校验通过即销毁，失败后刷新一张新的。
    await refreshCaptcha();
    registerRef.value?.getFormApi().setFieldValue('captcha', '');
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <AuthenticationRegister
    ref="registerRef"
    :form-schema="formSchema"
    :loading="loading"
    @submit="handleSubmit"
  />
</template>
