import { z } from '#/adapter/form';

/**
 * 与后端 PasswordStrengthValidator 同口径的密码强度规则：
 * 长度至少 8 位，且必须同时包含字母和数字。
 * 后端原文案：密码长度至少 8 位，且必须同时包含字母和数字
 */
export const PASSWORD_STRENGTH_MESSAGE =
  '密码长度至少 8 位，且必须同时包含字母和数字';

export function isStrongPassword(password: string): boolean {
  return (
    password.length >= 8 &&
    /[A-Za-z]/.test(password) &&
    /\d/.test(password)
  );
}

/** 必填密码的强度规则（新建租户管理员密码等） */
export function strongPasswordRule() {
  return z.string().refine(isStrongPassword, PASSWORD_STRENGTH_MESSAGE);
}

/**
 * 可留空的密码强度规则（管理端新建用户）：
 * 为空表示由系统生成随机密码；填了就必须符合强度规则。
 */
export function optionalStrongPasswordRule() {
  return z
    .string()
    .refine(
      (value) => value === '' || isStrongPassword(value),
      PASSWORD_STRENGTH_MESSAGE,
    )
    .optional();
}
