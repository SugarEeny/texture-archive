/**
 * useAppViewportHeight フックのテスト
 * 純粋関数 nextPeakHeight / applyAppHeight をユニットテストし、
 * フックの副作用（--app-height 設定・イベント登録）を統合テストする。
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import {
  nextPeakHeight,
  applyAppHeight,
  isOrientationConsistent,
  useAppViewportHeight
} from './useAppViewportHeight';

function mockMatchMedia(matches: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    }))
  );
}

// ---------------------------------------------------------------
// 純粋関数テスト
// ---------------------------------------------------------------

describe('nextPeakHeight', () => {
  it('currentInnerH が prevPeak より大きければ current を返す', () => {
    expect(nextPeakHeight(812, 874)).toBe(874);
  });

  it('currentInnerH が prevPeak 以下なら prevPeak を保持する（固着状態）', () => {
    expect(nextPeakHeight(874, 812)).toBe(874);
  });

  it('初回（prevPeak=0）は currentInnerH を返す', () => {
    expect(nextPeakHeight(0, 874)).toBe(874);
  });
});

describe('applyAppHeight', () => {
  beforeEach(() => {
    document.documentElement.style.removeProperty('--app-height');
  });

  it('正の値を渡すと --app-height が "<px>px" で設定される', () => {
    applyAppHeight(874);
    expect(document.documentElement.style.getPropertyValue('--app-height')).toBe('874px');
  });

  it('0 以下は無視（プロパティ変更なし）', () => {
    applyAppHeight(874);
    applyAppHeight(0);
    expect(document.documentElement.style.getPropertyValue('--app-height')).toBe('874px');
  });

  it('負の値も無視', () => {
    applyAppHeight(874);
    applyAppHeight(-1);
    expect(document.documentElement.style.getPropertyValue('--app-height')).toBe('874px');
  });
});

describe('isOrientationConsistent', () => {
  it('portrait 判定 × 縦長の読み（h>=w）は一致', () => {
    expect(isOrientationConsistent(true, 428, 926)).toBe(true);
  });

  it('portrait 判定 × 横長の読み（回転直後の stale 読み）は不一致', () => {
    expect(isOrientationConsistent(true, 926, 428)).toBe(false);
  });

  it('landscape 判定 × 横長の読みは一致', () => {
    expect(isOrientationConsistent(false, 926, 428)).toBe(true);
  });

  it('landscape 判定 × 縦長の読み（回転直後の stale 読み）は不一致', () => {
    expect(isOrientationConsistent(false, 428, 926)).toBe(false);
  });
});

// ---------------------------------------------------------------
// フック統合テスト
// ---------------------------------------------------------------

describe('useAppViewportHeight', () => {
  beforeEach(() => {
    document.documentElement.style.removeProperty('--app-height');
    // 既定は横長（matchMedia 既定モック=landscape と整合させる。個別テストで上書き可）
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 874, configurable: true });
    // visualViewport なし環境でのテスト
    Object.defineProperty(window, 'visualViewport', { value: null, configurable: true });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('matchMedia の向きと innerWidth/Height の向きが不一致（stale 読み）のとき --app-height を更新しない', () => {
    mockMatchMedia(true); // portrait 判定
    // だが innerWidth/Height は横長（回転直後の stale 読み）
    Object.defineProperty(window, 'innerWidth', { value: 926, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 428, configurable: true });
    renderHook(() => useAppViewportHeight());
    expect(document.documentElement.style.getPropertyValue('--app-height')).toBe('');
  });

  it('matchMedia の向きと innerWidth/Height の向きが一致するときは通常通り peak を反映する', () => {
    mockMatchMedia(true); // portrait 判定
    Object.defineProperty(window, 'innerWidth', { value: 428, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 926, configurable: true });
    renderHook(() => useAppViewportHeight());
    expect(document.documentElement.style.getPropertyValue('--app-height')).toBe('926px');
  });

  it('マウント時に window.innerHeight の値で --app-height が設定される', () => {
    renderHook(() => useAppViewportHeight());
    expect(document.documentElement.style.getPropertyValue('--app-height')).toBe('874px');
  });

  it('窓を低くすると --app-height も縮む（PC）', () => {
    renderHook(() => useAppViewportHeight());
    Object.defineProperty(window, 'innerHeight', { value: 600, configurable: true });
    window.dispatchEvent(new Event('resize'));
    expect(document.documentElement.style.getPropertyValue('--app-height')).toBe('600px');
  });

  it('iOS では縮んだ innerHeight を無視して最大値を保つ（キーボード収納後の固着対策）', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone)');
    renderHook(() => useAppViewportHeight());
    Object.defineProperty(window, 'innerHeight', { value: 812, configurable: true });
    window.dispatchEvent(new Event('resize'));
    // peak(874) が保持されるはず
    expect(document.documentElement.style.getPropertyValue('--app-height')).toBe('874px');
  });

  it('orientationchange で peak がリセットされ、新しい innerHeight で再設定される', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone)');
    renderHook(() => useAppViewportHeight());
    // 縮んだ状態で orientationchange（回転後に innerHeight が新しい値になった想定）
    Object.defineProperty(window, 'innerHeight', { value: 390, configurable: true });
    window.dispatchEvent(new Event('orientationchange'));
    expect(document.documentElement.style.getPropertyValue('--app-height')).toBe('390px');
  });

  it('PC の Fullscreen API 終了時、resize が続く間は確定させず、resize が静止してから最終値を peak として確定する', () => {
    vi.useFakeTimers();
    // 横長（width>height）を維持し isOrientationConsistent の判定に引っかからないようにする
    Object.defineProperty(window, 'innerWidth', { value: 1920, configurable: true });
    renderHook(() => useAppViewportHeight());

    // フルスクリーン中は chrome が消え innerHeight が増える
    Object.defineProperty(window, 'innerHeight', { value: 1080, configurable: true });
    window.dispatchEvent(new Event('resize'));
    expect(document.documentElement.style.getPropertyValue('--app-height')).toBe('1080px');

    // フルスクリーン終了。chrome 復帰アニメーション中は innerHeight が段階的に変化し、
    // その都度 resize が発火する（中間値が複数回発火し得る）
    document.dispatchEvent(new Event('fullscreenchange'));
    Object.defineProperty(window, 'innerHeight', { value: 950, configurable: true });
    window.dispatchEvent(new Event('resize'));
    vi.advanceTimersByTime(50); // デバウンス窓内に次の resize が来る想定

    Object.defineProperty(window, 'innerHeight', { value: 874, configurable: true });
    window.dispatchEvent(new Event('resize'));
    vi.advanceTimersByTime(50); // まだデバウンス窓内 → 未確定のまま

    // resize が止まってデバウンス窓を超えたら確定する
    vi.advanceTimersByTime(150);

    // 確定後は最大値比較を経由しない直接採用のため、収束後の通常 resize で
    // 中間値(1080)ではなく確定値(874)がベースラインになっていることを確認する
    // （900 は 874 より大きいので採用される。1080 に固着していれば 1080 のまま変化しない）
    Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true });
    window.dispatchEvent(new Event('resize'));
    expect(document.documentElement.style.getPropertyValue('--app-height')).toBe('900px');

    vi.useRealTimers();
  });

  it('アンマウント時にイベントリスナーが解除される（追加リスナー数が0に戻る）', () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');
    const { unmount } = renderHook(() => useAppViewportHeight());
    const added = addSpy.mock.calls.map((c) => c[0] as string);
    unmount();
    const removed = removeSpy.mock.calls.map((c) => c[0] as string);
    // 登録したイベント種別がすべて解除されていること
    for (const type of added) {
      expect(removed).toContain(type);
    }
  });
});
