import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useHorizontalWheelScroll } from './useHorizontalWheelScroll';

/** jsdom はレイアウトを持たず scrollWidth/clientWidth が常に 0 のため、明示的に作る */
function makeEl(scrollWidth: number, clientWidth: number): HTMLDivElement {
  const el = document.createElement('div');
  Object.defineProperty(el, 'scrollWidth', { value: scrollWidth, configurable: true });
  Object.defineProperty(el, 'clientWidth', { value: clientWidth, configurable: true });
  Object.defineProperty(el, 'scrollLeft', { value: 0, writable: true, configurable: true });
  document.body.appendChild(el);
  return el;
}

function fireWheel(el: HTMLElement, init: WheelEventInit): WheelEvent {
  const event = new WheelEvent('wheel', { cancelable: true, bubbles: true, ...init });
  el.dispatchEvent(event);
  return event;
}

describe('useHorizontalWheelScroll', () => {
  it('はみ出しているとき deltaY 分 scrollLeft を増やす', () => {
    const el = makeEl(1000, 500);
    const ref = { current: el };
    renderHook(() => useHorizontalWheelScroll(ref));

    fireWheel(el, { deltaY: 40, deltaX: 0 });
    expect(el.scrollLeft).toBe(40);
  });

  it('deltaY が負なら scrollLeft を減らす', () => {
    const el = makeEl(1000, 500);
    Object.defineProperty(el, 'scrollLeft', { value: 100, writable: true, configurable: true });
    const ref = { current: el };
    renderHook(() => useHorizontalWheelScroll(ref));

    fireWheel(el, { deltaY: -30, deltaX: 0 });
    expect(el.scrollLeft).toBe(70);
  });

  it('deltaX（トラックパッドの横スクロール）も scrollLeft に反映する', () => {
    const el = makeEl(1000, 500);
    const ref = { current: el };
    renderHook(() => useHorizontalWheelScroll(ref));

    fireWheel(el, { deltaY: 0, deltaX: 25 });
    expect(el.scrollLeft).toBe(25);
  });

  it('deltaX と deltaY の両方があれば合算する', () => {
    const el = makeEl(1000, 500);
    const ref = { current: el };
    renderHook(() => useHorizontalWheelScroll(ref));

    fireWheel(el, { deltaY: 10, deltaX: 5 });
    expect(el.scrollLeft).toBe(15);
  });

  it('はみ出していなければ scrollLeft を動かさない', () => {
    const el = makeEl(400, 500); // scrollWidth <= clientWidth
    const ref = { current: el };
    renderHook(() => useHorizontalWheelScroll(ref));

    fireWheel(el, { deltaY: 40 });
    expect(el.scrollLeft).toBe(0);
  });

  it('はみ出していなくても既定の挙動（preventDefault）は起こす＝ページ送りに渡さない', () => {
    const el = makeEl(400, 500);
    const ref = { current: el };
    renderHook(() => useHorizontalWheelScroll(ref));

    const event = fireWheel(el, { deltaY: 40 });
    expect(event.defaultPrevented).toBe(true);
  });

  it('はみ出しているときも既定の挙動を止める（preventDefault）', () => {
    const el = makeEl(1000, 500);
    const ref = { current: el };
    renderHook(() => useHorizontalWheelScroll(ref));

    const event = fireWheel(el, { deltaY: 40 });
    expect(event.defaultPrevented).toBe(true);
  });

  it('親要素の onWheel（ページ送り等の代理）は呼ばれない（stopPropagation）', () => {
    const el = makeEl(1000, 500);
    const parentHandler = vi.fn();
    el.parentElement?.addEventListener('wheel', parentHandler);
    const ref = { current: el };
    renderHook(() => useHorizontalWheelScroll(ref));

    fireWheel(el, { deltaY: 40 });
    expect(parentHandler).not.toHaveBeenCalled();
  });

  it('document の wheel リスナー（ページ送りの代理）にも伝播しない', () => {
    const el = makeEl(1000, 500);
    const documentHandler = vi.fn();
    document.addEventListener('wheel', documentHandler);
    const ref = { current: el };
    renderHook(() => useHorizontalWheelScroll(ref));

    fireWheel(el, { deltaY: 40 });
    document.removeEventListener('wheel', documentHandler);
    expect(documentHandler).not.toHaveBeenCalled();
  });

  it('アンマウント時にリスナーを外す', () => {
    const el = makeEl(1000, 500);
    const ref = { current: el };
    const { unmount } = renderHook(() => useHorizontalWheelScroll(ref));
    unmount();

    fireWheel(el, { deltaY: 40 });
    expect(el.scrollLeft).toBe(0); // 外れているので動かない
  });
});
