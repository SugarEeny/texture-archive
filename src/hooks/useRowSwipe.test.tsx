import { act, renderHook } from '@testing-library/react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useRowSwipe } from './useRowSwipe';
import { getOpenRowSwipeId, openRowSwipe, resetRowSwipeStoreForTest } from './rowSwipeOpenStore';
import { ROW_SWIPE_ACTION_WIDTH } from '../utils/rowSwipe';

const ACTIONS = 2 * ROW_SWIPE_ACTION_WIDTH;

function makeRow(): { row: HTMLElement; strip: HTMLElement } {
  const row = document.createElement('div');
  row.setAttribute('data-swipe-row', '');
  const strip = document.createElement('div');
  row.appendChild(strip);
  document.body.appendChild(row);
  return { row, strip };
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
function click() {
  return { stopPropagation: vi.fn(), preventDefault: vi.fn() };
}
function fireClick(
  api: { onClickCapture: (e: ReactMouseEvent) => void },
  c = click()
): ReturnType<typeof click> {
  api.onClickCapture(c as unknown as ReactMouseEvent);
  return c;
}

interface Opts {
  id: string;
  enabled: boolean;
  actionCount: number;
  fullSwipe?: () => void;
  rotation?: 0 | 90;
}
function setup(overrides?: Partial<Opts>, attach = true) {
  const { row, strip } = makeRow();
  const hook = renderHook((o: Opts) => useRowSwipe(o), {
    initialProps: { id: 'a', enabled: true, actionCount: 2, ...overrides }
  });
  const doAttach = () =>
    act(() => {
      hook.result.current.rowRef(row);
      hook.result.current.stripRef(strip);
    });
  if (attach) doAttach();
  return { row, strip, doAttach, ...hook };
}
/** 左へ dist だけゆっくりドラッグして離す */
function drag(row: Element, dist: number) {
  down(row, 300);
  vi.advanceTimersByTime(300);
  move(row, 300 - dist);
  up(row, 300 - dist);
}

/** transform に左右されない行の幅（offsetWidth）を与える。jsdom は 0 を返す */
function setLayoutWidth(row: HTMLElement, width: number) {
  Object.defineProperty(row, 'offsetWidth', { configurable: true, value: width });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  resetRowSwipeStoreForTest();
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('useRowSwipe', () => {
  it('横ドラッグでボタン列の幅が追従する', () => {
    const { row, strip } = setup();
    down(row, 300);
    vi.advanceTimersByTime(300);
    move(row, 270);
    expect(strip.style.width).toBe('30px');
    expect(strip.style.transition).toBe('none');
  });

  it('縦・mouse・画面端は何もしない', () => {
    const { row, strip } = setup();
    down(row, 300);
    move(row, 295, 340);
    expect(strip.style.width).toBe('0px');
    up(row, 295, 340);
    down(row, 300, 300, 'mouse');
    move(row, 250);
    expect(strip.style.width).toBe('0px');
    up(row, 250);
    down(row, 5);
    move(row, -40);
    expect(strip.style.width).toBe('0px');
  });

  it('enabled=false / actionCount=0 では何もしない', () => {
    for (const o of [{ enabled: false }, { actionCount: 0 }]) {
      const { row, strip } = setup(o);
      down(row, 300);
      move(row, 250);
      expect(strip.style.width).not.toBe('50px');
      up(row, 250);
      expect(getOpenRowSwipeId()).toBeNull();
    }
  });

  it('横に確定した時だけ touchmove を preventDefault する', () => {
    const { row } = setup();
    down(row, 300);
    expect(touchMove(row).defaultPrevented).toBe(false);
    move(row, 250);
    expect(touchMove(row).defaultPrevented).toBe(true);
    up(row, 250);
    down(row, 300);
    move(row, 298, 350);
    expect(touchMove(row).defaultPrevented).toBe(false);
  });

  it('半分以上で離すと開いてストアに載る', () => {
    const { row, strip, result } = setup();
    drag(row, 60);
    expect(getOpenRowSwipeId()).toBe('a');
    expect(result.current.isOpen).toBe(true);
    expect(strip.style.width).toBe(`${ACTIONS}px`);
    expect(strip.style.transition).toContain('width');
  });

  it('閾値未満なら戻る', () => {
    const { row, strip } = setup();
    drag(row, 30);
    expect(getOpenRowSwipeId()).toBeNull();
    expect(strip.style.width).toBe('0px');
  });

  it('別の行が開くと閉じる', () => {
    const { row, strip, result } = setup();
    drag(row, 60);
    act(() => openRowSwipe('b'));
    expect(result.current.isOpen).toBe(false);
    expect(strip.style.width).toBe('0px');
  });

  it('行の外の pointerdown / scroll で閉じる', () => {
    const { row, strip } = setup();
    drag(row, 60);
    const outside = document.createElement('div');
    document.body.appendChild(outside);
    down(outside, 300);
    expect(getOpenRowSwipeId()).toBeNull();
    expect(strip.style.width).toBe('0px');
    drag(row, 60);
    expect(getOpenRowSwipeId()).toBe('a');
    act(() => {
      document.body.dispatchEvent(new Event('scroll'));
    });
    expect(getOpenRowSwipeId()).toBeNull();
  });

  it('ボタン列の中から始めてもスワイプにしない', () => {
    const { strip } = setup();
    act(() => openRowSwipe('a'));
    down(strip, 300);
    move(strip, 250);
    up(strip, 250);
    expect(getOpenRowSwipeId()).toBe('a');
    expect(strip.style.width).toBe(`${ACTIONS}px`);
  });

  it('開いた行のタップは click を 1 回抑止して閉じ、次の pointerdown で解除する', () => {
    const { row, result } = setup();
    drag(row, 60);
    down(row, 300);
    up(row, 300);
    expect(getOpenRowSwipeId()).toBeNull();
    const c = fireClick(result.current);
    expect(c.stopPropagation).toHaveBeenCalled();
    expect(c.preventDefault).toHaveBeenCalled();
    expect(fireClick(result.current).stopPropagation).not.toHaveBeenCalled();
    drag(row, 60);
    down(row, 300);
    up(row, 300);
    down(row, 300);
    expect(fireClick(result.current).stopPropagation).not.toHaveBeenCalled();
  });

  it('横スワイプ直後の click は抑止し、次の pointerdown で解除する', () => {
    const { row, result } = setup();
    drag(row, 30);
    expect(fireClick(result.current).stopPropagation).toHaveBeenCalled();
    drag(row, 30);
    down(row, 300);
    expect(fireClick(result.current).stopPropagation).not.toHaveBeenCalled();
  });

  it('開いている別行を閉じたタップがこの行の上なら、その click を 1 回捨てる', () => {
    const a = setup({ id: 'a' });
    drag(a.row, 60);
    const b = setup({ id: 'b' });
    down(b.row, 300);
    expect(getOpenRowSwipeId()).toBeNull();
    expect(fireClick(b.result.current).stopPropagation).toHaveBeenCalled();
    expect(fireClick(b.result.current).stopPropagation).not.toHaveBeenCalled();
  });

  it('縦に確定すると開いている行は閉じる', () => {
    const { row } = setup();
    drag(row, 60);
    down(row, 300);
    move(row, 298, 350);
    expect(getOpenRowSwipeId()).toBeNull();
  });

  it('引ききりで fullSwipe を呼び、幅は 0 に戻す', () => {
    const fullSwipe = vi.fn();
    const { row, strip } = setup({ fullSwipe });
    setLayoutWidth(row, 400);
    drag(row, 250);
    expect(fullSwipe).toHaveBeenCalledTimes(1);
    expect(strip.style.width).toBe('0px');
    expect(getOpenRowSwipeId()).toBeNull();
  });

  it('行幅 0（jsdom）では引ききりにならず開く', () => {
    const fullSwipe = vi.fn();
    const { row } = setup({ fullSwipe });
    drag(row, 250);
    expect(fullSwipe).not.toHaveBeenCalled();
    expect(getOpenRowSwipeId()).toBe('a');
  });

  it('pointercancel で開始時の状態へ戻る', () => {
    const { row, strip } = setup();
    down(row, 300);
    vi.advanceTimersByTime(300);
    move(row, 230);
    ptr('pointercancel', row, 230);
    expect(strip.style.width).toBe('0px');
    expect(getOpenRowSwipeId()).toBeNull();
  });

  it('要素が後から来ても購読できる', () => {
    const { row, strip, doAttach } = setup(undefined, false);
    doAttach();
    down(row, 300);
    vi.advanceTimersByTime(300);
    move(row, 270);
    expect(strip.style.width).toBe('30px');
  });

  it('unmount で自分が開いていれば閉じる', () => {
    const { row, unmount } = setup();
    drag(row, 60);
    unmount();
    expect(getOpenRowSwipeId()).toBeNull();
  });

  // ビューアーの CSS 擬似回転（時計回り 90°）中は、見た目の左 = 画面の上になる
  describe('90° 回転中', () => {
    it('画面の上へ引く（見た目の左スワイプ）とボタン列が追従する', () => {
      const { row, strip } = setup({ rotation: 90 });
      down(row, 200, 300);
      vi.advanceTimersByTime(300);
      move(row, 200, 270);
      expect(strip.style.width).toBe('30px');
    });

    it('画面の横へ動かす（見た目の縦スクロール）では開かない', () => {
      const { row, strip } = setup({ rotation: 90 });
      down(row, 200, 300);
      move(row, 140, 300);
      up(row, 140, 300);
      expect(strip.style.width).toBe('0px');
      expect(getOpenRowSwipeId()).toBeNull();
    });

    // 回転後の bbox の幅は見た目の行の高さになる。それで測ると少し引いただけで引ききりになる
    it('引ききりの判定は回転前の行幅で測る', () => {
      const fullSwipe = vi.fn();
      const { row } = setup({ rotation: 90, fullSwipe });
      row.getBoundingClientRect = () => ({ width: 40, height: 400 }) as DOMRect;
      setLayoutWidth(row, 400);
      down(row, 200, 300);
      vi.advanceTimersByTime(300);
      move(row, 200, 150);
      up(row, 200, 150);
      expect(fullSwipe).not.toHaveBeenCalled();
      expect(getOpenRowSwipeId()).toBe('a');
    });
  });
});
