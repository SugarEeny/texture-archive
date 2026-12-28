import type { RefObject } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDashboardFullscreen } from './useDashboardFullscreen';

// jsdom は Fullscreen API / Screen Wake Lock API を実装していないため、
// どちらも「外部依存」としてスタブする（内部コラボレータのモックではない）。

function createTargetRef(): RefObject<HTMLElement | null> {
  const el = document.createElement('div');
  document.body.appendChild(el);
  return { current: el };
}

function stubFullscreenApi(target: HTMLElement, options?: { supported?: boolean }) {
  const supported = options?.supported !== false;
  const requestFullscreen = vi.fn().mockResolvedValue(undefined);
  const exitFullscreen = vi.fn().mockResolvedValue(undefined);
  // isSupported は documentElement 側の機能検出（utils/fullscreen）で決まる
  Object.defineProperty(document.documentElement, 'requestFullscreen', {
    configurable: true,
    value: supported ? vi.fn().mockResolvedValue(undefined) : undefined
  });
  Object.defineProperty(target, 'requestFullscreen', {
    configurable: true,
    value: supported ? requestFullscreen : undefined
  });
  Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exitFullscreen });
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null });
  return { requestFullscreen, exitFullscreen };
}

/** ブラウザが全画面に入った / 抜けたことをフックへ伝える（Esc での離脱もこれで再現できる） */
function setFullscreenElement(el: Element | null) {
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: el });
  document.dispatchEvent(new Event('fullscreenchange'));
}

interface FakeSentinel {
  released: boolean;
  release: () => Promise<void>;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
  /** ブラウザ側の自動解放（タブが背面に回った等）を再現する */
  autoRelease: () => void;
}

function stubWakeLock(options?: { fail?: boolean }) {
  const sentinels: FakeSentinel[] = [];
  const request = vi.fn(async (): Promise<FakeSentinel> => {
    if (options?.fail) throw new Error('wake lock denied');
    const listeners = new Set<() => void>();
    const sentinel: FakeSentinel = {
      released: false,
      release: vi.fn(async () => {
        sentinel.released = true;
      }),
      addEventListener: (_type, listener) => listeners.add(listener),
      removeEventListener: (_type, listener) => listeners.delete(listener),
      autoRelease: () => {
        sentinel.released = true;
        listeners.forEach((listener) => listener());
      }
    };
    sentinels.push(sentinel);
    return sentinel;
  });
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
  return { request, sentinels };
}

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
  document.dispatchEvent(new Event('visibilitychange'));
}

afterEach(() => {
  Reflect.deleteProperty(document.documentElement, 'requestFullscreen');
  Reflect.deleteProperty(document, 'exitFullscreen');
  Reflect.deleteProperty(document, 'fullscreenElement');
  Reflect.deleteProperty(document, 'visibilityState');
  Reflect.deleteProperty(navigator, 'wakeLock');
  document.body.innerHTML = '';
});

describe('useDashboardFullscreen / 全画面', () => {
  it('enter() で対象要素の requestFullscreen を呼ぶ', async () => {
    const ref = createTargetRef();
    const { requestFullscreen } = stubFullscreenApi(ref.current!);
    const { result } = renderHook(() => useDashboardFullscreen(ref));

    expect(result.current.isSupported).toBe(true);
    await act(async () => await result.current.enter());
    expect(requestFullscreen).toHaveBeenCalledTimes(1);
  });

  it('exit() で document.exitFullscreen を呼ぶ', async () => {
    const ref = createTargetRef();
    const { exitFullscreen } = stubFullscreenApi(ref.current!);
    const { result } = renderHook(() => useDashboardFullscreen(ref));

    act(() => setFullscreenElement(ref.current));
    expect(result.current.isFullscreen).toBe(true);
    await act(async () => await result.current.exit());
    expect(exitFullscreen).toHaveBeenCalledTimes(1);
  });

  it('Esc など外から抜けた場合も fullscreenchange で isFullscreen が false になる', () => {
    const ref = createTargetRef();
    stubFullscreenApi(ref.current!);
    const { result } = renderHook(() => useDashboardFullscreen(ref));

    act(() => setFullscreenElement(ref.current));
    expect(result.current.isFullscreen).toBe(true);
    // Esc は OS / ブラウザが処理するので、フックには fullscreenchange しか届かない
    act(() => setFullscreenElement(null));
    expect(result.current.isFullscreen).toBe(false);
  });

  it('ウィジェット内の要素が全画面になっても isFullscreen は true のまま', () => {
    const ref = createTargetRef();
    stubFullscreenApi(ref.current!);
    const inner = document.createElement('video');
    ref.current!.appendChild(inner);
    const { result } = renderHook(() => useDashboardFullscreen(ref));

    // 全画面要素はスタックなので、内側の動画が全画面に入ると fullscreenElement が差し替わる
    act(() => setFullscreenElement(inner));
    expect(result.current.isFullscreen).toBe(true);
  });

  it('対象要素の外が全画面になった場合は isFullscreen が false', () => {
    const ref = createTargetRef();
    stubFullscreenApi(ref.current!);
    // ドロワー等は createPortal(document.body) で対象要素の外に出る
    const outside = document.createElement('div');
    document.body.appendChild(outside);
    const { result } = renderHook(() => useDashboardFullscreen(ref));

    act(() => setFullscreenElement(outside));
    expect(result.current.isFullscreen).toBe(false);
  });

  it('Fullscreen API 非対応環境では isSupported が false / enter は no-op', async () => {
    const ref = createTargetRef();
    const { requestFullscreen } = stubFullscreenApi(ref.current!, { supported: false });
    const { result } = renderHook(() => useDashboardFullscreen(ref));

    expect(result.current.isSupported).toBe(false);
    await act(async () => await result.current.enter());
    expect(requestFullscreen).not.toHaveBeenCalled();
    expect(result.current.isFullscreen).toBe(false);
  });
});

describe('useDashboardFullscreen / スリープ防止', () => {
  it('全画面の間だけ Wake Lock を要求し、抜けるときに release する', async () => {
    const ref = createTargetRef();
    stubFullscreenApi(ref.current!);
    const { request, sentinels } = stubWakeLock();
    const { result } = renderHook(() => useDashboardFullscreen(ref));

    // 全画面に入るまでは要求しない
    expect(request).not.toHaveBeenCalled();
    expect(result.current.isAwake).toBe(false);

    act(() => setFullscreenElement(ref.current));
    await waitFor(() => expect(result.current.isAwake).toBe(true));
    expect(request).toHaveBeenCalledWith('screen');

    act(() => setFullscreenElement(null));
    await waitFor(() => expect(sentinels[0].released).toBe(true));
    expect(result.current.isAwake).toBe(false);
  });

  it('背面に回って可視に戻ったら Wake Lock を取り直す', async () => {
    const ref = createTargetRef();
    stubFullscreenApi(ref.current!);
    const { request, sentinels } = stubWakeLock();
    const { result } = renderHook(() => useDashboardFullscreen(ref));

    act(() => setFullscreenElement(ref.current));
    await waitFor(() => expect(result.current.isAwake).toBe(true));

    // タブが背面に回るとブラウザが勝手に解放する
    act(() => {
      sentinels[0].autoRelease();
      setVisibility('hidden');
    });
    await waitFor(() => expect(result.current.isAwake).toBe(false));

    act(() => setVisibility('visible'));
    await waitFor(() => expect(result.current.isAwake).toBe(true));
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('可視のまま解放されていなければ取り直さない', async () => {
    const ref = createTargetRef();
    stubFullscreenApi(ref.current!);
    const { request } = stubWakeLock();
    const { result } = renderHook(() => useDashboardFullscreen(ref));

    act(() => setFullscreenElement(ref.current));
    await waitFor(() => expect(result.current.isAwake).toBe(true));

    act(() => setVisibility('visible'));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  });

  it('Wake Lock 非対応環境でも全画面は動き、isAwake は false のまま', async () => {
    const ref = createTargetRef();
    const { requestFullscreen } = stubFullscreenApi(ref.current!);
    // navigator.wakeLock を生やさない = 非対応環境
    const { result } = renderHook(() => useDashboardFullscreen(ref));

    await act(async () => await result.current.enter());
    expect(requestFullscreen).toHaveBeenCalledTimes(1);

    act(() => setFullscreenElement(ref.current));
    expect(result.current.isFullscreen).toBe(true);
    await waitFor(() => expect(result.current.isAwake).toBe(false));
  });

  it('Wake Lock の取得に失敗しても全画面は維持され、isAwake は false', async () => {
    const ref = createTargetRef();
    stubFullscreenApi(ref.current!);
    const { request } = stubWakeLock({ fail: true });
    const { result } = renderHook(() => useDashboardFullscreen(ref));

    act(() => setFullscreenElement(ref.current));
    await waitFor(() => expect(request).toHaveBeenCalled());
    expect(result.current.isFullscreen).toBe(true);
    expect(result.current.isAwake).toBe(false);
  });

  it('アンマウントで Wake Lock を release する', async () => {
    const ref = createTargetRef();
    stubFullscreenApi(ref.current!);
    const { sentinels } = stubWakeLock();
    const { result, unmount } = renderHook(() => useDashboardFullscreen(ref));

    act(() => setFullscreenElement(ref.current));
    await waitFor(() => expect(result.current.isAwake).toBe(true));

    unmount();
    await waitFor(() => expect(sentinels[0].released).toBe(true));
  });
});
