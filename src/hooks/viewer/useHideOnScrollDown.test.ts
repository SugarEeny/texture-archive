import { describe, it, expect, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useHideOnScrollDown } from './useHideOnScrollDown';

function makeEl(scrollHeight = 2000, clientHeight = 500) {
  const el = document.createElement('div');
  Object.defineProperty(el, 'scrollHeight', { value: scrollHeight, configurable: true });
  Object.defineProperty(el, 'clientHeight', { value: clientHeight, configurable: true });
  el.scrollTop = 0;
  return el;
}

function scrollTo(el: HTMLElement, top: number) {
  act(() => {
    Object.defineProperty(el, 'scrollTop', { value: top, configurable: true, writable: true });
    el.dispatchEvent(new Event('scroll'));
  });
}

function setup(opts?: Parameters<typeof useHideOnScrollDown>[1], el = makeEl()) {
  const ref = { current: el };
  const hook = renderHook((p: typeof opts) => useHideOnScrollDown(ref, p), {
    initialProps: opts
  });
  return { el, ...hook };
}

describe('useHideOnScrollDown', () => {
  it('初期は visible', () => {
    expect(setup().result.current).toBe(true);
  });

  it('revealTop 以下では下へ動いても visible のまま', () => {
    const { el, result } = setup();
    scrollTo(el, 60);
    expect(result.current).toBe(true);
  });

  it('revealTop を越えて threshold 超で下へ動くと hidden、上へ threshold 超で visible', () => {
    const { el, result } = setup();
    scrollTo(el, 200);
    expect(result.current).toBe(false);
    scrollTo(el, 195);
    expect(result.current).toBe(false);
    scrollTo(el, 150);
    expect(result.current).toBe(true);
  });

  it('threshold 未満の揺れでは切り替わらない', () => {
    const { el, result } = setup();
    scrollTo(el, 200);
    expect(result.current).toBe(false);
    scrollTo(el, 197);
    scrollTo(el, 203);
    scrollTo(el, 196);
    expect(result.current).toBe(false);
  });

  it('隠れたまま下へ進んだ後は、その最下点から threshold 戻るまで出ない', () => {
    const { el, result } = setup();
    scrollTo(el, 200);
    scrollTo(el, 205);
    scrollTo(el, 300);
    scrollTo(el, 295);
    expect(result.current).toBe(false);
    scrollTo(el, 280);
    expect(result.current).toBe(true);
  });

  it('revealTop 以下に戻れば visible', () => {
    const { el, result } = setup();
    scrollTo(el, 300);
    expect(result.current).toBe(false);
    scrollTo(el, 70);
    expect(result.current).toBe(true);
  });

  it('末尾のバウンス（max 超えから戻る）では visible にならない', () => {
    // max = 2000 - 500 = 1500
    const { el, result } = setup();
    scrollTo(el, 1500);
    expect(result.current).toBe(false);
    scrollTo(el, 1540);
    scrollTo(el, 1510);
    scrollTo(el, 1500);
    expect(result.current).toBe(false);
  });

  it('forceVisible の間は hidden でも visible を返す', () => {
    const { el, result, rerender } = setup({ forceVisible: false });
    scrollTo(el, 300);
    expect(result.current).toBe(false);
    rerender({ forceVisible: true });
    expect(result.current).toBe(true);
    rerender({ forceVisible: false });
    expect(result.current).toBe(false);
  });

  it('scroll リスナーは passive で登録され、アンマウントで外れる', () => {
    const el = makeEl();
    const add = vi.spyOn(el, 'addEventListener');
    const remove = vi.spyOn(el, 'removeEventListener');
    const { unmount } = setup(undefined, el);
    expect(add).toHaveBeenCalledWith('scroll', expect.any(Function), { passive: true });
    unmount();
    expect(remove).toHaveBeenCalledWith('scroll', expect.any(Function));
  });

  it('値が変わらないスクロールでは再レンダーしない', () => {
    let renders = 0;
    const el = makeEl();
    const ref = { current: el };
    renderHook(() => {
      renders++;
      return useHideOnScrollDown(ref);
    });
    scrollTo(el, 300);
    const after = renders;
    scrollTo(el, 400);
    scrollTo(el, 500);
    expect(renders).toBe(after);
  });

  it('suspendRef が true の間は状態を変えず、解除後は現在位置を基準に再開する', () => {
    const suspendRef = { current: true };
    const { el, result } = setup({ suspendRef });
    scrollTo(el, 600);
    expect(result.current).toBe(true);
    suspendRef.current = false;
    scrollTo(el, 605);
    expect(result.current).toBe(true);
    scrollTo(el, 620);
    expect(result.current).toBe(false);
  });
});
