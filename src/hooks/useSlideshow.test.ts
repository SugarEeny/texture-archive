import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, fireEvent } from '@testing-library/react';
import { useSlideshow, shuffleSlides } from './useSlideshow';

/** document.visibilityState はゲッターなので defineProperty で差し替える */
function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => state
  });
  fireEvent(document, new Event('visibilitychange'));
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  setVisibility('visible');
});

describe('shuffleSlides', () => {
  it('元の配列を壊さない（呼び出し側が候補をそのまま持ち続けられる）', () => {
    const source = [1, 2, 3, 4, 5];
    shuffleSlides(source);
    expect(source).toEqual([1, 2, 3, 4, 5]);
  });

  it('要素を過不足なく含む（落とさない・増やさない）', () => {
    const result = shuffleSlides([1, 2, 3, 4, 5]);
    expect([...result].sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it('実際に並びを変える', () => {
    // Fisher-Yates の乱数を固定して決定的にする（0 は「常に先頭と入れ替える」）
    vi.spyOn(Math, 'random').mockReturnValue(0);
    expect(shuffleSlides([1, 2, 3, 4, 5])).not.toEqual([1, 2, 3, 4, 5]);
  });

  it('空 / 1件はそのまま返す', () => {
    expect(shuffleSlides([])).toEqual([]);
    expect(shuffleSlides(['a'])).toEqual(['a']);
  });
});

describe('useSlideshow', () => {
  it('intervalSec ごとに1つ進み、末尾まで行ったら先頭へ戻る', () => {
    const { result } = renderHook(() => useSlideshow({ length: 3, intervalSec: 5 }));

    expect(result.current).toBe(0);
    act(() => vi.advanceTimersByTime(5000));
    expect(result.current).toBe(1);
    act(() => vi.advanceTimersByTime(5000));
    expect(result.current).toBe(2);
    act(() => vi.advanceTimersByTime(5000));
    expect(result.current).toBe(0);
  });

  // フォトフレームとして掛けっぱなしにする使い方が前提。見えていない間も回すと端末が寝ない
  it('タブが背面の間は止め、戻ったら再開する', () => {
    const { result } = renderHook(() => useSlideshow({ length: 3, intervalSec: 5 }));

    setVisibility('hidden');
    act(() => vi.advanceTimersByTime(60_000));
    expect(result.current).toBe(0);

    setVisibility('visible');
    act(() => vi.advanceTimersByTime(5000));
    expect(result.current).toBe(1);
  });

  it('背面で開いたときは可視になるまで始めない', () => {
    setVisibility('hidden');
    const { result } = renderHook(() => useSlideshow({ length: 3, intervalSec: 5 }));

    act(() => vi.advanceTimersByTime(60_000));
    expect(result.current).toBe(0);
  });

  it('enabled=false（固定表示モード等）の間は進めない', () => {
    const { result } = renderHook(() =>
      useSlideshow({ length: 3, intervalSec: 5, enabled: false })
    );

    act(() => vi.advanceTimersByTime(60_000));
    expect(result.current).toBe(0);
  });

  it('進む先が無い（0件 / 1件）ならタイマーを張らない', () => {
    const spy = vi.spyOn(globalThis, 'setInterval');

    renderHook(() => useSlideshow({ length: 0, intervalSec: 5 }));
    renderHook(() => useSlideshow({ length: 1, intervalSec: 5 }));
    expect(spy).not.toHaveBeenCalled();
  });

  it('intervalSec が 0 以下ならタイマーを張らない（0ms の暴走を防ぐ）', () => {
    const spy = vi.spyOn(globalThis, 'setInterval');

    renderHook(() => useSlideshow({ length: 3, intervalSec: 0 }));
    expect(spy).not.toHaveBeenCalled();
  });

  it('length が 0 なら添字も 0', () => {
    const { result } = renderHook(() => useSlideshow({ length: 0, intervalSec: 5 }));
    expect(result.current).toBe(0);
  });

  // 内部カウンタは畳まずに増やし続けるので、件数が減っても範囲外を指してはいけない
  it('候補が減っても添字が新しい件数の範囲に収まる', () => {
    const { result, rerender } = renderHook(({ length }) => useSlideshow({ length, intervalSec: 5 }), {
      initialProps: { length: 5 }
    });

    act(() => vi.advanceTimersByTime(20_000));
    expect(result.current).toBe(4);

    rerender({ length: 2 });
    expect(result.current).toBeLessThan(2);
  });

  it('アンマウントでタイマーと購読を後始末する', () => {
    const clear = vi.spyOn(globalThis, 'clearInterval');
    const off = vi.spyOn(document, 'removeEventListener');
    const { unmount } = renderHook(() => useSlideshow({ length: 3, intervalSec: 5 }));

    unmount();
    expect(clear).toHaveBeenCalled();
    expect(off).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
  });
});
