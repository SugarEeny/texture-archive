import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useHeaderViewGesture, type HeaderViewGestureOptions } from './useHeaderViewGesture';
import { SCROLL_NAV_COOLDOWN_MS } from './viewer/viewerZoomConstants';

/** 幅 400px → コミット閾値は 100px（25%） */
function makeEl(): HTMLElement {
  const el = document.createElement('div');
  el.getBoundingClientRect = () => ({ width: 400 }) as DOMRect;
  document.body.appendChild(el);
  return el;
}
function ptr(type: string, target: Element, x: number, y = 300, pointerType = 'touch') {
  act(() => {
    target.dispatchEvent(
      new PointerEvent(type, { bubbles: true, pointerId: 1, pointerType, clientX: x, clientY: y })
    );
  });
}
const down = (t: Element, x: number, y?: number, pt?: string) => ptr('pointerdown', t, x, y, pt);
const move = (t: Element, x: number, y?: number) => ptr('pointermove', t, x, y);
const up = (t: Element, x: number, y?: number) => ptr('pointerup', t, x, y);
function touchMove(t: Element): TouchEvent {
  const ev = new Event('touchmove', { bubbles: true, cancelable: true }) as TouchEvent;
  act(() => {
    t.dispatchEvent(ev);
  });
  return ev;
}
function wheel(t: Element, deltaX: number, deltaY: number): WheelEvent {
  const ev = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX, deltaY });
  act(() => {
    t.dispatchEvent(ev);
  });
  return ev;
}
/** 左右に dx だけ動かして離す（閾値 100px 超なら切り替わる） */
function swipe(el: Element, dx: number, from = 200) {
  down(el, from);
  move(el, from + dx);
  up(el, from + dx);
}

function setup(overrides?: Partial<HeaderViewGestureOptions>) {
  const el = makeEl();
  const onNext = vi.fn();
  const onPrev = vi.fn();
  const options: HeaderViewGestureOptions = { el, enabled: true, onNext, onPrev, ...overrides };
  const hook = renderHook((o: HeaderViewGestureOptions) => useHeaderViewGesture(o), {
    initialProps: options
  });
  return { el, onNext, onPrev, ...hook };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('useHeaderViewGesture（スワイプ）', () => {
  it('左へ閾値以上で onNext、右で onPrev（離した時に 1 回だけ）', () => {
    const { el, onNext, onPrev } = setup();
    down(el, 300);
    move(el, 250);
    expect(onNext).not.toHaveBeenCalled();
    up(el, 150);
    expect(onNext).toHaveBeenCalledTimes(1);
    swipe(el, 150);
    expect(onPrev).toHaveBeenCalledTimes(1);
  });

  it('速いフリックは距離が足りなくても切り替わる', () => {
    const { el, onNext } = setup();
    down(el, 300);
    vi.advanceTimersByTime(40);
    move(el, 270);
    up(el, 270);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('閾値未満は何もしない', () => {
    const { el, onNext, onPrev } = setup();
    down(el, 300);
    vi.advanceTimersByTime(500);
    move(el, 280);
    up(el, 280);
    expect(onNext).not.toHaveBeenCalled();
    expect(onPrev).not.toHaveBeenCalled();
  });

  it('縦軸が固定されたら横に動いても切り替えない・touchmove も止めない', () => {
    const { el, onNext, onPrev } = setup();
    down(el, 200, 300);
    move(el, 205, 340);
    expect(touchMove(el).defaultPrevented).toBe(false);
    up(el, 50, 340);
    expect(onNext).not.toHaveBeenCalled();
    expect(onPrev).not.toHaveBeenCalled();
  });

  it('横軸が固定された時だけ touchmove を preventDefault する', () => {
    const { el } = setup();
    expect(touchMove(el).defaultPrevented).toBe(false);
    down(el, 300);
    move(el, 250);
    expect(touchMove(el).defaultPrevented).toBe(true);
  });

  it('mouse / enabled=false / 画面端 / pointercancel は無視する', () => {
    const { el, onNext, rerender } = setup();
    down(el, 300, 300, 'mouse');
    move(el, 100);
    up(el, 100);
    swipe(el, -200, 8);
    down(el, 300);
    move(el, 100);
    ptr('pointercancel', el, 100);
    expect(onNext).not.toHaveBeenCalled();

    rerender({ el, enabled: false, onNext, onPrev: vi.fn() });
    swipe(el, -200, 300);
    expect(onNext).not.toHaveBeenCalled();
  });

  it('フォーカスの無い入力欄の上からは切り替え、フォーカス中・スライダー・data-no-tab-swipe は除外', () => {
    const { el, onNext } = setup();
    const input = document.createElement('input');
    const slider = document.createElement('div');
    slider.setAttribute('role', 'slider');
    const noSwipe = document.createElement('div');
    noSwipe.setAttribute('data-no-tab-swipe', '');
    el.append(input, slider, noSwipe);

    swipe(input, -150, 300);
    expect(onNext).toHaveBeenCalledTimes(1);

    input.focus();
    swipe(input, -150, 300);
    swipe(slider, -150, 300);
    swipe(noSwipe, -150, 300);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('切り替えた直後の click を 1 回だけ捨て、次の pointerdown で解除する', () => {
    const { el, result } = setup();
    swipe(el, -150, 300);
    expect(result.current.consumeSuppressedClick()).toBe(true);
    expect(result.current.consumeSuppressedClick()).toBe(false);

    swipe(el, -150, 300);
    down(el, 300);
    expect(result.current.consumeSuppressedClick()).toBe(false);
  });

  it('切り替えなかったスワイプでは click を捨てない', () => {
    const { el, result } = setup();
    down(el, 300);
    vi.advanceTimersByTime(500);
    move(el, 280);
    up(el, 280);
    expect(result.current.consumeSuppressedClick()).toBe(false);
  });

  it('後から要素が来ても購読する', () => {
    const { result, rerender, onNext } = setup({ el: null });
    const el = makeEl();
    rerender({ el, enabled: true, onNext, onPrev: vi.fn() });
    swipe(el, -150, 300);
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(result.current.consumeSuppressedClick()).toBe(true);
  });
});

describe('useHeaderViewGesture（ホイール）', () => {
  it('下（deltaY > 0）で onNext、上で onPrev。常に preventDefault する', () => {
    const { el, onNext, onPrev } = setup();
    expect(wheel(el, 0, 40).defaultPrevented).toBe(true);
    expect(onNext).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(SCROLL_NAV_COOLDOWN_MS);
    wheel(el, 0, -40);
    expect(onPrev).toHaveBeenCalledTimes(1);
  });

  it('横ホイールは値の大きい軸の符号で判定する', () => {
    const { el, onNext, onPrev } = setup();
    wheel(el, 30, 5);
    expect(onNext).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(SCROLL_NAV_COOLDOWN_MS);
    wheel(el, -30, 5);
    expect(onPrev).toHaveBeenCalledTimes(1);
  });

  it('切り替え後はクールダウン中は無視する（preventDefault はする）', () => {
    const { el, onNext } = setup();
    wheel(el, 0, 40);
    expect(wheel(el, 0, 40).defaultPrevented).toBe(true);
    expect(onNext).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(SCROLL_NAV_COOLDOWN_MS);
    wheel(el, 0, 40);
    expect(onNext).toHaveBeenCalledTimes(2);
  });

  it('enabled=false では購読せず preventDefault もしない', () => {
    const { el, onNext } = setup({ enabled: false });
    expect(wheel(el, 0, 40).defaultPrevented).toBe(false);
    expect(onNext).not.toHaveBeenCalled();
  });
});
