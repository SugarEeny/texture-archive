import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useScrollCompensation } from './useScrollCompensation';

/** 高さの変化を手で起こせる ResizeObserver の差し替え */
let fire: (height: number) => void = () => {};
const OriginalRO = globalThis.ResizeObserver;

beforeEach(() => {
  globalThis.ResizeObserver = class {
    constructor(private cb: ResizeObserverCallback) {}
    observe(target: Element) {
      fire = (height) =>
        this.cb(
          [{ target, contentRect: { height } } as unknown as ResizeObserverEntry],
          this as unknown as ResizeObserver
        );
    }
    unobserve() {}
    disconnect() {
      fire = () => {};
    }
  } as unknown as typeof ResizeObserver;
});

afterEach(() => {
  globalThis.ResizeObserver = OriginalRO;
});

function setup(scrollTop: number) {
  const top = document.createElement('div');
  const scroller = document.createElement('div');
  scroller.scrollTop = scrollTop;
  const topRef = { current: top };
  const scrollRef = { current: scroller };
  const hook = renderHook(() => useScrollCompensation(topRef, scrollRef));
  return { scroller, hook };
}

describe('useScrollCompensation', () => {
  it('最初の計測ではスクロール位置を動かさない', () => {
    const { scroller } = setup(120);
    fire(60);
    expect(scroller.scrollTop).toBe(120);
  });

  it('上の要素が伸びた分だけ下へスクロールして、本体の見た目の位置を保つ', () => {
    const { scroller } = setup(120);
    fire(0);
    fire(60);
    expect(scroller.scrollTop).toBe(180);
  });

  it('上の要素が縮んだ分だけ上へスクロールする', () => {
    const { scroller } = setup(200);
    fire(80);
    fire(60);
    expect(scroller.scrollTop).toBe(180);
  });

  it('アンマウント後は補正しない', () => {
    const { scroller, hook } = setup(120);
    fire(0);
    hook.unmount();
    fire(60);
    expect(scroller.scrollTop).toBe(120);
  });
});
