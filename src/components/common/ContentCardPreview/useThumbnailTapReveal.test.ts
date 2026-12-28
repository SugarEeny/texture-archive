import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useThumbnailTapReveal } from './useThumbnailTapReveal';

function stubHover(none: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: none && q === '(hover: none)' }));
}

function setup() {
  const root = document.createElement('div');
  const inner = document.createElement('button');
  root.appendChild(inner);
  document.body.appendChild(root);
  const view = renderHook(() => useThumbnailTapReveal({ current: root }));
  return { ...view, root, inner };
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('useThumbnailTapReveal', () => {
  it('hover: hover の端末では表示せず picker を開く', () => {
    stubHover(false);
    const { result } = setup();
    const open = vi.fn();
    act(() => result.current.handleAreaClick(open));
    expect(open).toHaveBeenCalledTimes(1);
    expect(result.current.revealed).toBe(false);
  });

  it('hover: none の 1 回目は表示だけ、2 回目は閉じるだけで picker を開かない', () => {
    stubHover(true);
    const { result } = setup();
    const open = vi.fn();
    act(() => result.current.handleAreaClick(open));
    expect(result.current.revealed).toBe(true);
    act(() => result.current.handleAreaClick(open));
    expect(result.current.revealed).toBe(false);
    expect(open).not.toHaveBeenCalled();
  });

  it('外側の pointerdown で閉じ、内側では閉じない', () => {
    stubHover(true);
    const { result, inner } = setup();
    act(() => result.current.handleAreaClick(vi.fn()));
    act(() => {
      inner.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
    expect(result.current.revealed).toBe(true);
    act(() => {
      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
    expect(result.current.revealed).toBe(false);
  });

  it('閉じている間は pointerdown リスナーを張らない', () => {
    stubHover(true);
    const add = vi.spyOn(document, 'addEventListener');
    const { result } = setup();
    expect(add.mock.calls.some(([t]) => t === 'pointerdown')).toBe(false);
    act(() => result.current.handleAreaClick(vi.fn()));
    expect(add.mock.calls.some(([t]) => t === 'pointerdown')).toBe(true);
    add.mockRestore();
  });

  it('dismiss で閉じる', () => {
    stubHover(true);
    const { result } = setup();
    act(() => result.current.handleAreaClick(vi.fn()));
    act(() => result.current.dismiss());
    expect(result.current.revealed).toBe(false);
  });
});
