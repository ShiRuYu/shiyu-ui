/** 强制改密页路径：登录响应 mustChangePassword=true 时只能停留在此页。 */
export const CHANGE_PASSWORD_PATH = '/auth/change-password';

const STORAGE_KEY = 'shiyu-must-change-password';

/**
 * 强制改密标记持久化：token 本身会持久化，标记若只放内存，
 * 刷新页面即可绕过强制改密进主界面，故与 token 同级落 localStorage。
 */
export function isMustChangePassword(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setMustChangePassword(value: boolean) {
  try {
    if (value) localStorage.setItem(STORAGE_KEY, '1');
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 存储不可用时退化为本次会话内拦截（登录跳转仍生效）。
  }
}
