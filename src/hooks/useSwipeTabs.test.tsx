import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TAB_SWIPE_SNAP_MS, useSwipeTabs, type SwipeTabsOptions } from './useSwipeTabs';

/** 幅 400px → コミット閾値は 100px（25%） */
const WIDTH = 400;

function makeEl(): HTMLElement {
  const el = document.createElement('div');
  el.getBoundingClientRect = () => ({ width: WIDTH }) as DOMRect;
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
const settle = () => act(() => vi.advanceTimersByTime(TAB_SWIPE_SNAP_MS));

function setup(overrides?: Partial<SwipeTabsOptions>) {
  const el = makeEl();
  const track = document.createElement('div');
  const onChange = vi.fn();
  const options: SwipeTabsOptions = {
    el,
    enabled: true,
    index: 1,
    count: 3,
    onChange,
    ...overrides
  };
  const hook = renderHook((o: SwipeTabsOptions) => useSwipeTabs(o), { initialProps: options });
  hook.result.current.attachTrack(track);
  return { el, track, onChange, ...hook };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('useSwipeTabs', () => {
  it('attachTrack が基準位置 translateX(-100%) へ初期化する', () => {
    const { track } = setup();
    expect(track.style.transform).toBe('translateX(-100%)');
    expect(track.style.transition).toBe('none');
  });

  it('左へ閾値以上で next を確定し、transform を基準へ戻す', () => {
    const { el, track, onChange, result } = setup();
    down(el, 300);
    move(el, 250);
    vi.advanceTimersByTime(300);
    move(el, 150);
    expect(track.style.transform).toBe('translateX(calc(-100% + -150px))');
    expect(result.current.isDragging).toBe(true);
    up(el, 150);
    expect(track.style.transform).toBe('translateX(-200%)');
    expect(onChange).not.toHaveBeenCalled();
    settle();
    expect(onChange).toHaveBeenCalledWith(2);
    expect(track.style.transform).toBe('translateX(-100%)');
    expect(result.current.isDragging).toBe(false);
  });

  it('右へ閾値以上で prev', () => {
    const { el, onChange } = setup();
    down(el, 100);
    move(el, 150);
    vi.advanceTimersByTime(300);
    move(el, 250);
    up(el, 250);
    settle();
    expect(onChange).toHaveBeenCalledWith(0);
  });

  it('速いフリックは短距離でも移る', () => {
    const { el, onChange } = setup();
    down(el, 300);
    move(el, 270);
    vi.advanceTimersByTime(20);
    up(el, 270);
    settle();
    expect(onChange).toHaveBeenCalledWith(2);
  });

  it('距離も速度も足りなければ元位置へ戻り onChange しない', () => {
    const { el, track, onChange, result } = setup();
    down(el, 300);
    move(el, 260);
    vi.advanceTimersByTime(1000);
    up(el, 260);
    expect(track.style.transform).toBe('translateX(-100%)');
    settle();
    expect(onChange).not.toHaveBeenCalled();
    expect(result.current.isDragging).toBe(false);
  });

  it('先頭で右 / 末尾で左へのドラッグは 0.3 倍で追従し、確定しない', () => {
    const { el, track, onChange } = setup({ index: 0 });
    down(el, 100);
    move(el, 200);
    expect(track.style.transform).toBe('translateX(calc(-100% + 30px))');
    vi.advanceTimersByTime(1000);
    up(el, 300);
    settle();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('縦軸が固定されたら何もしない（preventDefault しない・追従しない）', () => {
    const { el, track, onChange, result } = setup();
    down(el, 200, 300);
    move(el, 205, 340);
    expect(touchMove(el).defaultPrevented).toBe(false);
    expect(track.style.transform).toBe('translateX(-100%)');
    up(el, 205, 340);
    expect(onChange).not.toHaveBeenCalled();
    expect(result.current.isDragging).toBe(false);
  });

  it('横軸が固定されたら touchmove を preventDefault する', () => {
    const { el } = setup();
    down(el, 200, 300);
    expect(touchMove(el).defaultPrevented).toBe(false);
    move(el, 150, 302);
    expect(touchMove(el).defaultPrevented).toBe(true);
  });

  it('mouse は無視する', () => {
    const { el, onChange, result } = setup();
    down(el, 300, 300, 'mouse');
    move(el, 100);
    up(el, 100);
    expect(result.current.isDragging).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('enabled=false では動かない', () => {
    const { el, onChange } = setup({ enabled: false });
    down(el, 300);
    move(el, 100);
    up(el, 100);
    settle();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('入力部品・data-no-tab-swipe・画面端から始めたら動かない', () => {
    const { el, onChange } = setup();
    el.innerHTML = '<input id="i" /><div data-no-tab-swipe><b id="n"></b></div>';
    for (const [target, x] of [
      [el.querySelector('#i')!, 300],
      [el.querySelector('#n')!, 300],
      [el, 5]
    ] as const) {
      down(target, x);
      move(target, x - 150);
      up(target, x - 150);
      settle();
    }
    expect(onChange).not.toHaveBeenCalled();
  });

  it('左スワイプで操作を出す行（data-swipe-row）の上から始めたら動かない', () => {
    // 行のボタン列とタブの切り替えが同時に動かないように、行の上はその行に任せる
    const { el, onChange } = setup();
    el.innerHTML = '<div data-swipe-row><span id="r">曲名</span></div>';
    const r = el.querySelector('#r')!;
    down(r, 300);
    move(r, 150);
    up(r, 150);
    settle();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('ボタンの上から始めても動く', () => {
    const { el, onChange } = setup();
    el.innerHTML = '<button id="b">x</button>';
    const b = el.querySelector('#b')!;
    down(b, 300);
    move(b, 250);
    vi.advanceTimersByTime(300);
    move(b, 150);
    up(b, 150);
    settle();
    expect(onChange).toHaveBeenCalledWith(2);
  });

  it('確定後の click を 1 回だけ抑止し、次の pointerdown で解除する', () => {
    const { el, result } = setup();
    down(el, 300);
    move(el, 250);
    vi.advanceTimersByTime(300);
    move(el, 150);
    up(el, 150);
    expect(result.current.consumeSuppressedClick()).toBe(true);
    expect(result.current.consumeSuppressedClick()).toBe(false);

    down(el, 300);
    move(el, 250);
    vi.advanceTimersByTime(300);
    move(el, 150);
    up(el, 150);
    settle();
    down(el, 200);
    expect(result.current.consumeSuppressedClick()).toBe(false);
  });

  it('確定しなかったスワイプでは click を抑止しない', () => {
    const { el, result } = setup();
    down(el, 300);
    move(el, 260);
    vi.advanceTimersByTime(1000);
    up(el, 260);
    expect(result.current.consumeSuppressedClick()).toBe(false);
  });

  it('マウント時に要素が無く後から現れても購読される', () => {
    const { el, onChange, rerender, track } = setup({ el: null });
    rerender({ el, enabled: true, index: 1, count: 3, onChange });
    down(el, 300);
    move(el, 250);
    vi.advanceTimersByTime(300);
    move(el, 150);
    up(el, 150);
    settle();
    expect(onChange).toHaveBeenCalledWith(2);
    expect(track.style.transform).toBe('translateX(-100%)');
  });
});
