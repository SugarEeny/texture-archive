// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useDocumentCompletion } from './useDocumentCompletion';

type Options = Parameters<typeof useDocumentCompletion>[0];

function setup(overrides: Partial<Options> = {}) {
  const el = document.createElement('div');
  const initialProps: Options = {
    el,
    ready: true,
    atEnd: true,
    scrollMode: true,
    writingMode: 'horizontal',
    enabled: true,
    onExit: vi.fn(),
    ...overrides
  };
  const hook = renderHook((p: Options) => useDocumentCompletion(p), { initialProps });
  return { el, props: initialProps, ...hook };
}

const key = (init: KeyboardEventInit) =>
  act(() => void window.dispatchEvent(new KeyboardEvent('keydown', init)));

function wheel(el: HTMLElement, deltaY: number, at: number) {
  const event = new WheelEvent('wheel', { deltaY });
  Object.defineProperty(event, 'timeStamp', { value: at });
  act(() => void el.dispatchEvent(event));
}

function swipe(el: HTMLElement, from: [number, number], to: [number, number]) {
  const touch = ([clientX, clientY]: [number, number]) => ({ clientX, clientY }) as Touch;
  act(() => {
    el.dispatchEvent(new TouchEvent('touchstart', { touches: [touch(from)] }));
    el.dispatchEvent(new TouchEvent('touchend', { changedTouches: [touch(to)] }));
  });
}

describe('useDocumentCompletion', () => {
  it('ページ送りは、末尾でさらに送ったときだけ開く', () => {
    const advance = vi.fn();
    const { result, rerender, props } = setup({ scrollMode: false, atEnd: false });
    act(() => result.current.guardNext(advance)());
    expect(advance).toHaveBeenCalledTimes(1);
    expect(result.current.open).toBe(false);

    rerender({ ...props, atEnd: true });
    expect(result.current.open).toBe(false);
    act(() => result.current.guardNext(advance)());
    expect(advance).toHaveBeenCalledTimes(1);
    expect(result.current.open).toBe(true);
  });

  it('本文の準備ができる前の末尾は数えない', () => {
    const advance = vi.fn();
    const { result } = setup({ scrollMode: false, ready: false });
    act(() => result.current.guardNext(advance)());
    expect(advance).toHaveBeenCalled();
    expect(result.current.open).toBe(false);
  });

  it('スクロール表示のキーは押し直しで開き、押しっぱなしでは開かない', () => {
    const { result } = setup();
    key({ key: 'ArrowDown', repeat: true });
    expect(result.current.open).toBe(false);
    key({ key: 'ArrowDown' });
    expect(result.current.open).toBe(true);
  });

  it('末尾へ着いたホイール操作の続きでは開かず、間を置いた次の操作で開く', () => {
    const { result, el, rerender, props } = setup({ atEnd: false });
    wheel(el, 100, 1000);
    rerender({ ...props, atEnd: true });
    wheel(el, 50, 1100);
    wheel(el, 20, 1200);
    expect(result.current.open).toBe(false);
    wheel(el, 40, 2000);
    expect(result.current.open).toBe(true);
  });

  it('末尾から始めた指の送りで開く（横書きは上へ、縦書きは右へ）', () => {
    const horizontal = setup();
    swipe(horizontal.el, [100, 100], [100, 300]);
    expect(horizontal.result.current.open).toBe(false);
    swipe(horizontal.el, [100, 300], [100, 100]);
    expect(horizontal.result.current.open).toBe(true);

    const vertical = setup({ writingMode: 'vertical' });
    swipe(vertical.el, [100, 100], [300, 100]);
    expect(vertical.result.current.open).toBe(true);
  });

  it('開いている間は戻る向きのキーで本文へ戻り、Esc は離脱', () => {
    const { result, props } = setup();
    act(() => result.current.show());
    key({ key: 'Escape' });
    expect(props.onExit).toHaveBeenCalled();
    key({ key: 'PageUp' });
    expect(result.current.open).toBe(false);
  });
});
