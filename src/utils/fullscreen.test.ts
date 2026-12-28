import { describe, it, expect, afterEach } from 'vitest';
import { canUseNativeFullscreen } from './fullscreen';

describe('canUseNativeFullscreen', () => {
  const original = document.documentElement.requestFullscreen;

  afterEach(() => {
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      value: original,
      configurable: true,
      writable: true
    });
  });

  it('requestFullscreen が関数のとき true を返す', () => {
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      value: () => Promise.resolve(),
      configurable: true,
      writable: true
    });
    expect(canUseNativeFullscreen()).toBe(true);
  });

  it('requestFullscreen が存在しないとき false を返す（iOS Safari 相当）', () => {
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      value: undefined,
      configurable: true,
      writable: true
    });
    expect(canUseNativeFullscreen()).toBe(false);
  });
});
