// @vitest-environment jsdom
/**
 * useVideoPictureInPicture: 標準 PiP API + iOS webkit フォールバックを吸収する薄いラッパー。
 * jsdom は PiP を実装しないため、video 要素と document の関連プロパティ/メソッドをモックする。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useVideoPictureInPicture } from './useVideoPictureInPicture';
import { logger } from '../utils/logger';

type FakeVideo = HTMLVideoElement & {
  __listeners: Record<string, Array<() => void>>;
};

function makeVideoRef(overrides: Partial<FakeVideo> = {}) {
  const listeners: Record<string, Array<() => void>> = {};
  const el = {
    __listeners: listeners,
    addEventListener: (type: string, cb: () => void) => {
      (listeners[type] ??= []).push(cb);
    },
    removeEventListener: (type: string, cb: () => void) => {
      listeners[type] = (listeners[type] ?? []).filter((l) => l !== cb);
    },
    requestPictureInPicture: vi.fn().mockResolvedValue(undefined),
    ...overrides
  } as unknown as FakeVideo;
  const fire = (type: string) => listeners[type]?.slice().forEach((cb) => cb());
  return { ref: { current: el as HTMLVideoElement | null }, fire, el };
}

describe('useVideoPictureInPicture', () => {
  beforeEach(() => {
    Object.defineProperty(document, 'pictureInPictureEnabled', {
      value: true,
      configurable: true
    });
    Object.defineProperty(document, 'pictureInPictureElement', {
      value: null,
      configurable: true,
      writable: true
    });
    (document as unknown as { exitPictureInPicture?: () => Promise<void> }).exitPictureInPicture =
      vi.fn().mockResolvedValue(undefined);
    delete (HTMLVideoElement.prototype as unknown as { webkitSetPresentationMode?: unknown })
      .webkitSetPresentationMode;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('supported は canUsePiP() の結果を反映する（標準API対応）', () => {
    const { ref } = makeVideoRef();
    const { result } = renderHook(() => useVideoPictureInPicture(ref, vi.fn()));
    expect(result.current.supported).toBe(true);
  });

  it('標準/webkit いずれも非対応なら supported=false', () => {
    Object.defineProperty(document, 'pictureInPictureEnabled', {
      value: false,
      configurable: true
    });
    const { ref } = makeVideoRef();
    const { result } = renderHook(() => useVideoPictureInPicture(ref, vi.fn()));
    expect(result.current.supported).toBe(false);
  });

  it('初期状態は active=false, pending=false', () => {
    const { ref } = makeVideoRef();
    const { result } = renderHook(() => useVideoPictureInPicture(ref, vi.fn()));
    expect(result.current.active).toBe(false);
    expect(result.current.pending).toBe(false);
  });

  it('toggle() で requestPictureInPicture が呼ばれる（標準API）', async () => {
    const { ref } = makeVideoRef();
    const { result } = renderHook(() => useVideoPictureInPicture(ref, vi.fn()));
    await act(async () => {
      await result.current.toggle();
    });
    expect(ref.current!.requestPictureInPicture).toHaveBeenCalledTimes(1);
  });

  it('標準APIとwebkit APIの両方が存在する場合はwebkitを優先する（iOS Safari: pictureInPictureEnabled=true でも requestPictureInPicture は NotSupportedError で失敗するため）', async () => {
    const webkitSetPresentationMode = vi.fn();
    const { ref } = makeVideoRef({
      webkitSetPresentationMode
    } as unknown as Partial<FakeVideo>);
    const { result } = renderHook(() => useVideoPictureInPicture(ref, vi.fn()));
    await act(async () => {
      await result.current.toggle();
    });
    expect(webkitSetPresentationMode).toHaveBeenCalledWith('picture-in-picture');
    expect(ref.current!.requestPictureInPicture).not.toHaveBeenCalled();
  });

  it('enterpictureinpicture イベントで active=true になる', () => {
    const { ref, fire } = makeVideoRef();
    const { result } = renderHook(() => useVideoPictureInPicture(ref, vi.fn()));
    act(() => fire('enterpictureinpicture'));
    expect(result.current.active).toBe(true);
  });

  it('leavepictureinpicture イベントで active=false になり onLeave が呼ばれる', () => {
    const onLeave = vi.fn();
    const { ref, fire } = makeVideoRef();
    const { result } = renderHook(() => useVideoPictureInPicture(ref, onLeave));
    act(() => fire('enterpictureinpicture'));
    act(() => fire('leavepictureinpicture'));
    expect(result.current.active).toBe(false);
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('active 中に toggle() すると exitPictureInPicture が呼ばれる', async () => {
    const { ref, fire } = makeVideoRef();
    const { result } = renderHook(() => useVideoPictureInPicture(ref, vi.fn()));
    act(() => fire('enterpictureinpicture'));
    Object.defineProperty(document, 'pictureInPictureElement', {
      value: ref.current,
      configurable: true
    });
    await act(async () => {
      await result.current.toggle();
    });
    expect(document.exitPictureInPicture).toHaveBeenCalledTimes(1);
  });

  it('toggle() 実行中は pending=true になり、完了後 false に戻る', async () => {
    let resolveRequest!: () => void;
    const { ref } = makeVideoRef({
      requestPictureInPicture: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveRequest = resolve as () => void;
          })
      ) as unknown as FakeVideo['requestPictureInPicture']
    });
    const { result } = renderHook(() => useVideoPictureInPicture(ref, vi.fn()));

    let togglePromise!: Promise<void>;
    act(() => {
      togglePromise = result.current.toggle();
    });
    expect(result.current.pending).toBe(true);

    await act(async () => {
      resolveRequest();
      await togglePromise;
    });
    expect(result.current.pending).toBe(false);
  });

  it('videoRef.current が null のとき toggle() は例外を投げない', async () => {
    const ref = { current: null };
    const { result } = renderHook(() => useVideoPictureInPicture(ref, vi.fn()));
    await expect(result.current.toggle()).resolves.toBeUndefined();
  });

  it('requestPictureInPicture が reject しても toggle() は例外を投げず、ログに記録する（iOS 等の失敗対策）', async () => {
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    const { ref } = makeVideoRef({
      requestPictureInPicture: vi.fn().mockRejectedValue(new Error('NotAllowedError'))
    });
    const { result } = renderHook(() => useVideoPictureInPicture(ref, vi.fn()));
    await expect(result.current.toggle()).resolves.toBeUndefined();
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it('requestPictureInPicture が reject しても pending は false に戻り active は false のまま', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => {});
    const { ref } = makeVideoRef({
      requestPictureInPicture: vi.fn().mockRejectedValue(new Error('NotAllowedError'))
    });
    const { result } = renderHook(() => useVideoPictureInPicture(ref, vi.fn()));
    await act(async () => {
      await result.current.toggle();
    });
    expect(result.current.pending).toBe(false);
    expect(result.current.active).toBe(false);
  });

  it('初期状態は error=null', () => {
    const { ref } = makeVideoRef();
    const { result } = renderHook(() => useVideoPictureInPicture(ref, vi.fn()));
    expect(result.current.error).toBeNull();
  });

  it('失敗時に error へメッセージが設定される（Web Inspector が使えない環境向けの画面表示用）', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => {});
    const { ref } = makeVideoRef({
      requestPictureInPicture: vi.fn().mockRejectedValue(new Error('NotAllowedError'))
    });
    const { result } = renderHook(() => useVideoPictureInPicture(ref, vi.fn()));
    await act(async () => {
      await result.current.toggle();
    });
    expect(result.current.error).toContain('NotAllowedError');
  });

  it('dismissError() で error が null に戻る', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => {});
    const { ref } = makeVideoRef({
      requestPictureInPicture: vi.fn().mockRejectedValue(new Error('NotAllowedError'))
    });
    const { result } = renderHook(() => useVideoPictureInPicture(ref, vi.fn()));
    await act(async () => {
      await result.current.toggle();
    });
    expect(result.current.error).not.toBeNull();
    act(() => result.current.dismissError());
    expect(result.current.error).toBeNull();
  });

  it('次回 toggle() 成功時に error がクリアされる', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => {});
    const requestPictureInPicture = vi
      .fn()
      .mockRejectedValueOnce(new Error('NotAllowedError'))
      .mockResolvedValueOnce(undefined);
    const { ref } = makeVideoRef({ requestPictureInPicture });
    const { result } = renderHook(() => useVideoPictureInPicture(ref, vi.fn()));
    await act(async () => {
      await result.current.toggle();
    });
    expect(result.current.error).not.toBeNull();

    await act(async () => {
      await result.current.toggle();
    });
    expect(result.current.error).toBeNull();
  });

  it('iOS webkit フォールバック: 標準API非対応環境で toggle() が webkitSetPresentationMode を呼ぶ', async () => {
    Object.defineProperty(document, 'pictureInPictureEnabled', {
      value: false,
      configurable: true
    });
    const webkitSetPresentationMode = vi.fn();
    const { ref } = makeVideoRef({
      webkitSetPresentationMode
    } as unknown as Partial<FakeVideo>);
    const { result } = renderHook(() => useVideoPictureInPicture(ref, vi.fn()));
    await act(async () => {
      await result.current.toggle();
    });
    expect(webkitSetPresentationMode).toHaveBeenCalledWith('picture-in-picture');
  });

  it('iOS webkit: webkitpresentationmodechanged で picture-in-picture → active=true', () => {
    Object.defineProperty(document, 'pictureInPictureEnabled', {
      value: false,
      configurable: true
    });
    const { ref, fire, el } = makeVideoRef({
      webkitSetPresentationMode: vi.fn()
    } as unknown as Partial<FakeVideo>);
    (el as unknown as { webkitPresentationMode: string }).webkitPresentationMode =
      'picture-in-picture';
    const { result } = renderHook(() => useVideoPictureInPicture(ref, vi.fn()));
    act(() => fire('webkitpresentationmodechanged'));
    expect(result.current.active).toBe(true);
  });

  it('iOS webkit: webkitpresentationmodechanged で inline → active=false かつ onLeave が呼ばれる', () => {
    Object.defineProperty(document, 'pictureInPictureEnabled', {
      value: false,
      configurable: true
    });
    const onLeave = vi.fn();
    const { ref, fire, el } = makeVideoRef({
      webkitSetPresentationMode: vi.fn()
    } as unknown as Partial<FakeVideo>);
    const fakeEl = el as unknown as { webkitPresentationMode: string };
    fakeEl.webkitPresentationMode = 'picture-in-picture';
    const { result } = renderHook(() => useVideoPictureInPicture(ref, onLeave));
    act(() => fire('webkitpresentationmodechanged'));
    expect(result.current.active).toBe(true);

    fakeEl.webkitPresentationMode = 'inline';
    act(() => fire('webkitpresentationmodechanged'));
    expect(result.current.active).toBe(false);
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('アンマウント時にイベントリスナーを解除する', () => {
    const { ref } = makeVideoRef();
    const removeSpy = vi.spyOn(ref.current!, 'removeEventListener');
    const { unmount } = renderHook(() => useVideoPictureInPicture(ref, vi.fn()));
    unmount();
    expect(removeSpy).toHaveBeenCalledWith('enterpictureinpicture', expect.any(Function));
    expect(removeSpy).toHaveBeenCalledWith('leavepictureinpicture', expect.any(Function));
  });
});
