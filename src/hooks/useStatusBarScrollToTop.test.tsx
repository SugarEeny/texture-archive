import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { renderHook } from '@testing-library/react';
import {
  useStatusBarScrollToTop,
  STATUS_BAR_PARK_CLASS,
  STATUS_BAR_RESTORE_TIMEOUT_MS,
  STATUS_BAR_PARK_SETTLE_MS
} from './useStatusBarScrollToTop';

// jsdom は window のスクロールを持たないので、scrollTo を scrollY の書き換えに置き換えて
// 「iOS が window を 0 へ戻した」状態を作る
function setWindowScrollY(y: number) {
  Object.defineProperty(window, 'scrollY', { value: y, configurable: true, writable: true });
}

function fire(target: EventTarget, type: string) {
  target.dispatchEvent(new Event(type));
}

/** iOS がステータスバーのタップで window を 0 へ戻した */
function statusBarTap() {
  setWindowScrollY(0);
  fire(window, 'scroll');
}

describe('useStatusBarScrollToTop', () => {
  let el: HTMLDivElement;
  let elScrollTo: Mock;
  let winScrollTo: Mock;

  const setup = (enabled = true) =>
    renderHook((p: { enabled: boolean }) => useStatusBarScrollToTop({ el, enabled: p.enabled }), {
      initialProps: { enabled }
    });

  beforeEach(() => {
    vi.useFakeTimers();
    // 指を離してからの経過を performance.now で測るので、起点を十分先にずらしておく
    vi.advanceTimersByTime(10_000);
    setWindowScrollY(0);
    winScrollTo = vi.fn((_x: number, y: number) => setWindowScrollY(y));
    window.scrollTo = winScrollTo as unknown as typeof window.scrollTo;
    el = document.createElement('div');
    el.scrollTop = 500;
    elScrollTo = vi.fn();
    el.scrollTo = elScrollTo as unknown as typeof el.scrollTo;
    document.body.appendChild(el);
  });
  afterEach(() => {
    vi.useRealTimers();
    el.remove();
    document.documentElement.classList.remove(STATUS_BAR_PARK_CLASS);
  });

  it('有効になると <html> に目印を付けて window を 1px 下げる', () => {
    setup();
    expect(document.documentElement.classList.contains(STATUS_BAR_PARK_CLASS)).toBe(true);
    expect(winScrollTo).toHaveBeenLastCalledWith(0, 1);
  });

  it('ステータスバーのタップで本文を滑らかに先頭へ戻し、止まって静まってから window を 1px へ戻す', () => {
    setup();
    winScrollTo.mockClear();
    statusBarTap();
    expect(elScrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    // 戻り途中は 1px へ戻さない（iOS の戻るアニメとぶつかって本文が途中で止まった）
    expect(winScrollTo).not.toHaveBeenCalled();
    fire(el, 'scrollend');
    // 止まった直後もまだ戻さない。iOS の戻るアニメが続いていて 0 へ引き戻され、
    // 0 のまま終わると次のタップが効かなくなった
    expect(winScrollTo).not.toHaveBeenCalled();
    vi.advanceTimersByTime(STATUS_BAR_PARK_SETTLE_MS);
    expect(winScrollTo).toHaveBeenLastCalledWith(0, 1);
  });

  it('戻す前に iOS の戻るアニメの scroll が続いたら、静まるまで待ち直す', () => {
    el.scrollTop = 0;
    setup();
    winScrollTo.mockClear();
    statusBarTap();
    vi.advanceTimersByTime(STATUS_BAR_PARK_SETTLE_MS - 1);
    statusBarTap();
    vi.advanceTimersByTime(STATUS_BAR_PARK_SETTLE_MS - 1);
    expect(winScrollTo).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(winScrollTo).toHaveBeenLastCalledWith(0, 1);
  });

  it('1px へ戻したのに 0 のままなら、もう一度戻す（2 回目以降のタップを効かせ続ける）', () => {
    el.scrollTop = 0;
    setup();
    statusBarTap();
    // iOS がアニメ中で scrollTo を飲み込んだ状態
    winScrollTo.mockImplementationOnce(() => undefined);
    vi.advanceTimersByTime(STATUS_BAR_PARK_SETTLE_MS);
    expect(window.scrollY).toBe(0);
    vi.advanceTimersByTime(STATUS_BAR_PARK_SETTLE_MS);
    expect(window.scrollY).toBe(1);
  });

  it('戻り途中にもう一度 0 が来ても二重に戻さない', () => {
    setup();
    statusBarTap();
    statusBarTap();
    expect(elScrollTo).toHaveBeenCalledTimes(1);
  });

  it('scrollend が来なくても時間切れで window を 1px へ戻す', () => {
    setup();
    winScrollTo.mockClear();
    statusBarTap();
    vi.advanceTimersByTime(STATUS_BAR_RESTORE_TIMEOUT_MS + STATUS_BAR_PARK_SETTLE_MS);
    expect(winScrollTo).toHaveBeenLastCalledWith(0, 1);
  });

  it('本文が既に先頭なら戻さずに window を 1px へ戻す', () => {
    el.scrollTop = 0;
    setup();
    winScrollTo.mockClear();
    statusBarTap();
    expect(elScrollTo).not.toHaveBeenCalled();
    vi.advanceTimersByTime(STATUS_BAR_PARK_SETTLE_MS);
    expect(winScrollTo).toHaveBeenLastCalledWith(0, 1);
  });

  it('指で引いて window が 0 になったのは無視し、離して落ち着いてから 1px へ戻す', () => {
    setup();
    fire(window, 'touchstart');
    statusBarTap();
    fire(window, 'touchend');
    statusBarTap();
    expect(elScrollTo).not.toHaveBeenCalled();
    winScrollTo.mockClear();
    vi.advanceTimersByTime(STATUS_BAR_PARK_SETTLE_MS);
    expect(winScrollTo).toHaveBeenLastCalledWith(0, 1);
  });

  describe('ページ自身のスクロール領域（本文の外枠以外）', () => {
    let inner: HTMLDivElement;
    let innerScrollTo: Mock;

    beforeEach(() => {
      inner = document.createElement('div');
      innerScrollTo = vi.fn();
      inner.scrollTo = innerScrollTo as unknown as typeof inner.scrollTo;
      el.appendChild(inner);
    });

    /** 利用者が inner を縦にスクロールした */
    const scrollInner = (top: number) => {
      inner.scrollTop = top;
      fire(inner, 'scroll');
    };

    it('最後に縦へスクロールした領域を先頭へ戻し、外枠は触らない', () => {
      setup();
      scrollInner(300);
      statusBarTap();
      expect(innerScrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
      expect(elScrollTo).not.toHaveBeenCalled();
    });

    it('戻した領域の scrollend を待ってから window を 1px へ戻す', () => {
      setup();
      scrollInner(300);
      winScrollTo.mockClear();
      statusBarTap();
      fire(inner, 'scrollend');
      vi.advanceTimersByTime(STATUS_BAR_PARK_SETTLE_MS);
      expect(winScrollTo).toHaveBeenLastCalledWith(0, 1);
    });

    it('横にしか動いていない領域（scrollTop 0）は覚えず、外枠を戻す', () => {
      setup();
      scrollInner(0);
      statusBarTap();
      expect(innerScrollTo).not.toHaveBeenCalled();
      expect(elScrollTo).toHaveBeenCalled();
    });

    it('覚えた領域が画面から外れていたら外枠を戻す', () => {
      setup();
      scrollInner(300);
      inner.remove();
      statusBarTap();
      expect(innerScrollTo).not.toHaveBeenCalled();
      expect(elScrollTo).toHaveBeenCalled();
    });

    it('覚えた領域が既に先頭へ戻っていたら外枠を戻す', () => {
      setup();
      scrollInner(300);
      inner.scrollTop = 0;
      statusBarTap();
      expect(innerScrollTo).not.toHaveBeenCalled();
      expect(elScrollTo).toHaveBeenCalled();
    });
  });

  it('入力欄にフォーカスがある間の 0 は無視する', () => {
    setup();
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    statusBarTap();
    expect(elScrollTo).not.toHaveBeenCalled();
    input.remove();
  });

  it('無効になると目印を外して window を 0 へ戻し、0 が来ても反応しない', () => {
    const { rerender } = setup();
    rerender({ enabled: false });
    expect(document.documentElement.classList.contains(STATUS_BAR_PARK_CLASS)).toBe(false);
    expect(winScrollTo).toHaveBeenLastCalledWith(0, 0);
    statusBarTap();
    expect(elScrollTo).not.toHaveBeenCalled();
  });

  it('最初から無効なら目印も付けず window も動かさない', () => {
    setup(false);
    expect(document.documentElement.classList.contains(STATUS_BAR_PARK_CLASS)).toBe(false);
    expect(winScrollTo).not.toHaveBeenCalled();
  });
});
