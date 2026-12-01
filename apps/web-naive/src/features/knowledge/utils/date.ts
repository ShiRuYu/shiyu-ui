/**
 * 后端 LocalDateTime 线格式（`yyyy-MM-dd HH:mm:ss`，无时区、无 `T` 分隔符）。
 *
 * Safari 的 `Date` 解析器不接受这种格式（Chrome 能解析），直接
 * `new Date(value)` 会得到 Invalid Date。本工具按固定格式严格解析，
 * 再按本地时区构造 `Date`，与 Chrome 下 `new Date(value)` 的语义一致。
 * dayjs 不在 web-naive 的直接依赖里（只在根 package.json 的 catalog），
 * 这里不用 dayjs，避免引入解析不到的依赖。
 */
const BACKEND_DATE_TIME_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/;

/** 按后端线格式（或 ISO 8601）解析，解析失败返回 `undefined`。 */
export function parseBackendDateTime(value?: null | string): Date | undefined {
  if (!value) return undefined;
  const text = value.trim();
  const match = BACKEND_DATE_TIME_PATTERN.exec(text);
  if (match) {
    const [, year, month, day, hour, minute, second] = match;
    const date = new Date(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      Number(second),
    );
    return Number.isNaN(date.getTime()) ? undefined : date;
  }
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** 格式化为本地时间字符串，空值或非法值显示 `-`。 */
export function formatBackendDateTime(value?: null | string): string {
  const date = parseBackendDateTime(value);
  return date ? date.toLocaleString() : '-';
}
