/**
 * 文档 blob 预览的窗口打开逻辑。
 *
 * 不能用 `window.open(url, '_blank', 'noopener')` 再以返回值判拦截：
 * 按规范，带 `noopener` 时 `window.open` 恒返回 `null`（标签页其实
 * 已经打开），据此报错就是误报，且随手 `revokeObjectURL` 还会把刚
 * 打开的预览弄坏。
 *
 * 正确做法：点击时同步预开空白窗口（保住用户手势，避免异步取 blob
 * 后被弹窗拦截），手动断开 `opener` 达到 noopener 的隔离效果，
 * blob 到手后再导航过去。此时返回值非空才代表真的打开了，
 * 为 `null` 才是真被拦截。
 */

/** 同步预开预览窗口；被浏览器拦截时返回 `null`。 */
export function openPreviewWindow(): null | Window {
  const win = window.open('', '_blank');
  if (win) {
    // 等价于 noopener：预览页拿不到 window.opener，
    // 但我们仍持有窗口引用可以导航和关闭。
    win.opener = null;
  }
  return win;
}

/**
 * 把 blob 展示到预开的预览窗口里。
 * object URL 在窗口 load 后回收，load 不触发时用兜底定时回收，
 * 避免预览还没加载完 URL 就失效。
 */
export function showBlobInPreviewWindow(win: Window, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  win.addEventListener('load', () => URL.revokeObjectURL(url), {
    once: true,
  });
  window.setTimeout(() => URL.revokeObjectURL(url), 300_000);
  win.location.href = url;
}
