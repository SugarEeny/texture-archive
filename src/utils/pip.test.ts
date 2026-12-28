import { describe, it, expect, afterEach } from 'vitest';
import { canUsePiP } from './pip';

describe('canUsePiP', () => {
  const originalEnabled = (document as unknown as { pictureInPictureEnabled?: boolean })
    .pictureInPictureEnabled;
  const originalWebkit = (
    HTMLVideoElement.prototype as unknown as { webkitSetPresentationMode?: unknown }
  ).webkitSetPresentationMode;
  const originalStandalone = (navigator as unknown as { standalone?: boolean }).standalone;

  afterEach(() => {
    Object.defineProperty(document, 'pictureInPictureEnabled', {
      value: originalEnabled,
      configurable: true,
      writable: true
    });
    Object.defineProperty(HTMLVideoElement.prototype, 'webkitSetPresentationMode', {
      value: originalWebkit,
      configurable: true,
      writable: true
    });
    Object.defineProperty(navigator, 'standalone', {
      value: originalStandalone,
      configurable: true,
      writable: true
    });
  });

  it('document.pictureInPictureEnabled が true なら true を返す', () => {
    Object.defineProperty(document, 'pictureInPictureEnabled', {
      value: true,
      configurable: true,
      writable: true
    });
    expect(canUsePiP()).toBe(true);
  });

  it('標準APIもwebkit APIも無ければ false を返す', () => {
    Object.defineProperty(document, 'pictureInPictureEnabled', {
      value: undefined,
      configurable: true,
      writable: true
    });
    Object.defineProperty(HTMLVideoElement.prototype, 'webkitSetPresentationMode', {
      value: undefined,
      configurable: true,
      writable: true
    });
    expect(canUsePiP()).toBe(false);
  });

  it('webkitSetPresentationMode が関数なら true を返す（iOS Safari 相当）', () => {
    Object.defineProperty(document, 'pictureInPictureEnabled', {
      value: undefined,
      configurable: true,
      writable: true
    });
    Object.defineProperty(HTMLVideoElement.prototype, 'webkitSetPresentationMode', {
      value: () => {},
      configurable: true,
      writable: true
    });
    expect(canUsePiP()).toBe(true);
  });

  it('navigator.standalone=true（iOS PWA/ホーム画面追加）のときは API が使えても false を返す', () => {
    Object.defineProperty(document, 'pictureInPictureEnabled', {
      value: true,
      configurable: true,
      writable: true
    });
    Object.defineProperty(HTMLVideoElement.prototype, 'webkitSetPresentationMode', {
      value: () => {},
      configurable: true,
      writable: true
    });
    Object.defineProperty(navigator, 'standalone', {
      value: true,
      configurable: true,
      writable: true
    });
    expect(canUsePiP()).toBe(false);
  });

  it('navigator.standalone=false（通常のブラウザタブ）では従来どおり判定する', () => {
    Object.defineProperty(document, 'pictureInPictureEnabled', {
      value: true,
      configurable: true,
      writable: true
    });
    Object.defineProperty(navigator, 'standalone', {
      value: false,
      configurable: true,
      writable: true
    });
    expect(canUsePiP()).toBe(true);
  });
});
