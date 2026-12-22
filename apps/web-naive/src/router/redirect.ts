/**
 * 登录跳转目标白名单：只接受站内相对路径。
 * 拒绝绝对 URL、协议相对 `//host`、反斜杠变体与控制字符，
 * 防止开放重定向；非法值回落 fallback（默认首页）。
 */
function sanitizeRedirectPath(
  value: null | string | undefined,
  fallback: string,
): string {
  if (!value) return fallback;
  let decoded = value;
  // 最多解码两轮，挡住 %252f%252fevil.com 这类双重编码绕过
  for (let i = 0; i < 2; i++) {
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    } catch {
      return fallback;
    }
  }
  const path = decoded.trim();
  if (
    !path.startsWith('/') ||
    path.startsWith('//') ||
    path.includes('\\') ||
    // eslint-disable-next-line no-control-regex
    /[\u0000-\u001F\u007F]/.test(path)
  ) {
    return fallback;
  }
  return path;
}

export { sanitizeRedirectPath };
