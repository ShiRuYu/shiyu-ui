<script lang="ts" setup>
import type { VbenFormSchema } from '@vben/common-ui';
import type { Recordable } from '@vben/types';

import { computed, h, onMounted, ref } from 'vue';

import { AuthenticationCodeLogin, z } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { message } from '#/adapter/naive';
import {
  captchaApi,
  codeLoginApi,
  sendVerificationCodeApi,
} from '#/features/iam';
import { useAuthStore } from '#/store';

defineOptions({ name: 'CodeLogin' });

const loading = ref(false);
const authStore = useAuthStore();
const CODE_LENGTH = 6;

/**
 * 图形验证码 key：签发短信验证码时校验并消耗，登录提交时把同一个 key
 * 原样带上（后端 CodeLoginRequest.captchaKey 为 @NotBlank；短信码校验
 * 本身不再重复校验图形码）。
 */
const captchaKey = ref('');
/** 图形验证码图片（data URI）。后端 CaptchaVO.image 是原始 SVG 字符串。 */
const captchaImage = ref('');
const codeLoginRef = ref<{ getFormApi: () => any } | null>(null);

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
  return [
    {
      component: 'VbenInput',
      componentProps: {
        placeholder: $t('authentication.mobile'),
      },
      // 后端 CodeLoginRequest 的字段名是 phone，不是 phoneNumber。
      fieldName: 'phone',
      label: $t('authentication.mobile'),
      rules: z
        .string()
        .min(1, { message: $t('authentication.mobileTip') })
        .refine((v) => /^\d{11}$/.test(v), {
          message: $t('authentication.mobileErrortip'),
        }),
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
        codeLength: CODE_LENGTH,
        createText: (countdown: number) => {
          const text =
            countdown > 0
              ? $t('authentication.sendText', [countdown])
              : $t('authentication.sendCode');
          return text;
        },
        handleSendCode: async () => {
          const values = await codeLoginRef.value
            ?.getFormApi()
            .getValues();
          const phone = values?.phone as string | undefined;
          const captcha = values?.captcha as string | undefined;
          if (!phone || !captcha) {
            message.warning('请先填写手机号和图形验证码');
            throw new Error('phone and captcha are required');
          }
          if (!/^\d{11}$/.test(phone)) {
            message.warning($t('authentication.mobileErrortip'));
            throw new Error('invalid phone');
          }
          if (!captchaKey.value) {
            message.warning('图形验证码未加载，请刷新重试');
            throw new Error('captchaKey is empty');
          }
          try {
            await sendVerificationCodeApi({
              captchaCode: captcha,
              captchaKey: captchaKey.value,
              channel: 'SMS',
              recipient: phone,
            });
            message.success('短信验证码已发送，请查收');
          } catch (error) {
            // 图形验证码校验通过即销毁，失败后刷新一张新的，避免旧 key 残留。
            await refreshCaptcha();
            codeLoginRef.value?.getFormApi().setFieldValue('captcha', '');
            throw error;
          }
        },
        placeholder: $t('authentication.code'),
      },
      fieldName: 'code',
      label: $t('authentication.code'),
      rules: z.string().length(CODE_LENGTH, {
        message: $t('authentication.codeTip', [CODE_LENGTH]),
      }),
    },
  ];
});
/**
 * 异步处理登录操作
 * Asynchronously handle the login process
 * @param values 登录表单数据
 */
async function handleLogin(values: Recordable<any>) {
  loading.value = true;
  try {
    // 只发后端 CodeLoginRequest 的三个字段：captcha（图形码明文）不发，
    // 只发签发短信码时用的 captchaKey。
    const loginResult = await codeLoginApi({
      captchaKey: captchaKey.value,
      code: values.code,
      phone: values.phone,
    });
    // codeLoginApi 返回与普通登录同形的 LoginResponseVO（含 accessToken）：
    // 必须走同一会话建立流程（写 token → 拉用户信息 / 权限码 → 跳首页），
    // 只弹“登录成功”而不建会话，用户实际并未登录。成功提示与跳转
    // 都由 establishSession 负责；它抛错时按登录失败处理（刷新图形码）。
    await authStore.establishSession(loginResult);
  } catch {
    // 图形验证码校验通过即销毁，失败后刷新一张新的。
    await refreshCaptcha();
    codeLoginRef.value?.getFormApi().setFieldValue('captcha', '');
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <AuthenticationCodeLogin
    ref="codeLoginRef"
    :form-schema="formSchema"
    :loading="loading"
    @submit="handleLogin"
  />
</template>
