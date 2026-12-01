import { beforeEach, describe, expect, it, vi } from 'vitest';

const accessStoreMock = vi.hoisted(() => ({
  accessToken: null as null | string,
}));
const requestMock = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
  upload: vi.fn(),
  download: vi.fn(),
}));
vi.mock('@vben/stores', () => ({
  useAccessStore: () => accessStoreMock,
}));
vi.mock('#/shared/api/request', () => ({
  baseRequestClient: requestMock,
  requestClient: requestMock,
}));

import {
  captchaApi,
  codeLoginApi,
  forgetPasswordApi,
  registerApi,
  sendVerificationCodeApi,
} from '../core/auth';

describe('iam auth endpoints', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    accessStoreMock.accessToken = 'current-token';
    requestMock.get.mockResolvedValue({});
    requestMock.post.mockResolvedValue({});
  });

  it('register posts the backend LoginRequest fields', async () => {
    await registerApi({
      captcha: 'ab12',
      captchaKey: 'captcha-key',
      email: 'ada@example.com',
      emailCode: '123456',
      password: 'secret99',
      username: 'ada',
    });

    expect(requestMock.post).toHaveBeenCalledTimes(1);
    expect(requestMock.post).toHaveBeenCalledWith('/api/iam/auth/register', {
      captcha: 'ab12',
      captchaKey: 'captcha-key',
      email: 'ada@example.com',
      emailCode: '123456',
      password: 'secret99',
      username: 'ada',
    });
  });

  it('code login posts phone (not phoneNumber) with captchaKey', async () => {
    await codeLoginApi({
      captchaKey: 'captcha-key',
      code: '123456',
      phone: '13800000000',
    });

    expect(requestMock.post).toHaveBeenCalledTimes(1);
    expect(requestMock.post).toHaveBeenCalledWith('/api/iam/auth/code-login', {
      captchaKey: 'captcha-key',
      code: '123456',
      phone: '13800000000',
    });
  });

  it('forget password posts all four backend fields', async () => {
    await forgetPasswordApi({
      captchaKey: 'captcha-key',
      code: '123456',
      email: 'ada@example.com',
      newPassword: 'secret99',
    });

    expect(requestMock.post).toHaveBeenCalledTimes(1);
    expect(requestMock.post).toHaveBeenCalledWith(
      '/api/iam/auth/forget-password',
      {
        captchaKey: 'captcha-key',
        code: '123456',
        email: 'ada@example.com',
        newPassword: 'secret99',
      },
    );
  });

  it('send verification code posts channel/recipient/captcha fields', async () => {
    await sendVerificationCodeApi({
      captchaCode: 'ab12',
      captchaKey: 'captcha-key',
      channel: 'EMAIL',
      recipient: 'ada@example.com',
    });
    await sendVerificationCodeApi({
      captchaCode: 'cd34',
      captchaKey: 'captcha-key-2',
      channel: 'SMS',
      recipient: '13800000000',
    });

    expect(requestMock.post).toHaveBeenNthCalledWith(
      1,
      '/api/iam/auth/send-verification-code',
      {
        captchaCode: 'ab12',
        captchaKey: 'captcha-key',
        channel: 'EMAIL',
        recipient: 'ada@example.com',
      },
    );
    expect(requestMock.post).toHaveBeenNthCalledWith(
      2,
      '/api/iam/auth/send-verification-code',
      {
        captchaCode: 'cd34',
        captchaKey: 'captcha-key-2',
        channel: 'SMS',
        recipient: '13800000000',
      },
    );
  });

  it('captcha fetches the backend captcha endpoint', async () => {
    await captchaApi();

    expect(requestMock.get).toHaveBeenCalledTimes(1);
    expect(requestMock.get).toHaveBeenCalledWith('/api/iam/auth/captcha');
  });
});
