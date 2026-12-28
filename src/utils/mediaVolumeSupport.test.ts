import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  canSetMediaVolume,
  isIosWebKit,
  prefersAudioOnlyVideoLayers,
  resetMediaVolumeSupportForTest
} from './mediaVolumeSupport';

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'maxTouchPoints');
  resetMediaVolumeSupportForTest();
});

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';
// iPadOS の Safari は既定で Mac を名乗る
const IPAD_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15';

function fakeDevice(ua: string, maxTouchPoints: number) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
  // jsdom の navigator には maxTouchPoints が無いので、本体のプロパティとして置く（afterEach で消す）
  Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: maxTouchPoints });
  resetMediaVolumeSupportForTest();
}

describe('isIosWebKit', () => {
  it('iPhone は true', () => {
    fakeDevice(IPHONE_UA, 5);
    expect(isIosWebKit()).toBe(true);
  });
  it('Mac を名乗る iPad（タッチあり）は true', () => {
    fakeDevice(IPAD_UA, 5);
    expect(isIosWebKit()).toBe(true);
  });
  it('タッチの無い Mac は false', () => {
    fakeDevice(IPAD_UA, 0);
    expect(isIosWebKit()).toBe(false);
  });
});

describe('canSetMediaVolume', () => {
  it('通常の環境では true', () => {
    expect(canSetMediaVolume()).toBe(true);
  });

  it('volume の書き込みが無視される環境は false', () => {
    const real = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = real(tag);
      Object.defineProperty(el, 'volume', { get: () => 1, set: () => {} });
      return el;
    });
    expect(canSetMediaVolume()).toBe(false);
  });

  it('iOS は volume を書き戻せても false（Safari 27 は 0.5 を読み戻すが iOS の決定どおりミュートだけにする）', () => {
    fakeDevice(IPHONE_UA, 5);
    expect(canSetMediaVolume()).toBe(false);
  });

  it('結果をキャッシュし 2 回目は要素を作らない', () => {
    canSetMediaVolume();
    const spy = vi.spyOn(document, 'createElement');
    canSetMediaVolume();
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('prefersAudioOnlyVideoLayers', () => {
  it('iOS / iPadOS でだけ true（volume が書き戻せるかには依らない）', () => {
    expect(prefersAudioOnlyVideoLayers()).toBe(false);
    fakeDevice(IPHONE_UA, 5);
    expect(prefersAudioOnlyVideoLayers()).toBe(true);
    fakeDevice(IPAD_UA, 5);
    expect(prefersAudioOnlyVideoLayers()).toBe(true);
  });
});
