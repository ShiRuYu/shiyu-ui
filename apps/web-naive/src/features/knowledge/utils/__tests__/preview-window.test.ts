import { afterEach, describe, expect, it, vi } from 'vitest';

import { openPreviewWindow, showBlobInPreviewWindow } from '../preview-window';

function fakeWindow() {
  return {
    addEventListener: vi.fn(),
    close: vi.fn(),
    location: { href: '' },
    opener: {} as unknown,
  };
}

describe('document preview window', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('opens without noopener so a successful open is not misread as blocked', () => {
    const win = fakeWindow();
    const open = vi.fn(() => win);
    vi.stubGlobal('open', open);

    // 带 'noopener' 时 window.open 恒返回 null，旧逻辑据此误报拦截；
    // 预开空白窗口 + 手动断 opener，返回值才能真实反映是否被拦截。
    expect(openPreviewWindow()).toBe(win);
    expect(open).toHaveBeenCalledWith('', '_blank');
    expect(win.opener).toBeNull();
  });

  it('returns null only when the browser really blocks the window', () => {
    vi.stubGlobal(
      'open',
      vi.fn(() => null),
    );

    expect(openPreviewWindow()).toBeNull();
  });

  it('navigates the pre-opened window to the blob and revokes after load', () => {
    vi.useFakeTimers();
    const win = fakeWindow();
    const createObjectURL = vi.fn(() => 'blob:preview');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });

    showBlobInPreviewWindow(
      win as unknown as Window,
      new Blob(['x'], { type: 'application/pdf' }),
    );

    expect(win.location.href).toBe('blob:preview');
    expect(revokeObjectURL).not.toHaveBeenCalled();

    const onLoad = win.addEventListener.mock.calls[0]?.[1] as () => void;
    onLoad();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:preview');
    vi.useRealTimers();
  });
});
