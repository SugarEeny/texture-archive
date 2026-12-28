import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TAB_SWIPE_SNAP_MS } from '@/hooks/useSwipeTabs';
import { SwipeTabPanels } from './SwipeTabPanels';

function ptr(type: string, target: Element, x: number, y = 300) {
  act(() => {
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        pointerId: 1,
        pointerType: 'touch',
        clientX: x,
        clientY: y
      })
    );
  });
}

function setup(extra?: Partial<React.ComponentProps<typeof SwipeTabPanels>>) {
  const onChange = vi.fn();
  const onClick = vi.fn();
  const utils = render(
    <SwipeTabPanels
      activeIndex={1}
      count={3}
      onChange={onChange}
      renderPanel={(i) => (
        <button data-testid={`panel-${i}`} onClick={onClick}>
          panel{i}
        </button>
      )}
      className='h-40'
      panelClassName='p-4'
      {...extra}
    />
  );
  const outer = utils.container.firstElementChild as HTMLElement;
  outer.getBoundingClientRect = () => ({ width: 400 }) as DOMRect;
  return { ...utils, outer, onChange, onClick };
}

function swipeLeft(outer: HTMLElement) {
  ptr('pointerdown', outer, 300);
  ptr('pointermove', outer, 250);
  act(() => {
    vi.advanceTimersByTime(300);
  });
  ptr('pointermove', outer, 150);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
});
afterEach(() => vi.useRealTimers());

describe('SwipeTabPanels', () => {
  it('今の枠だけ描き、隣の枠は空。トラックは translateX(-100%) が基準', () => {
    const { container, outer } = setup();
    expect(screen.getByTestId('panel-1')).toBeTruthy();
    expect(screen.queryByTestId('panel-0')).toBeNull();
    expect(screen.queryByTestId('panel-2')).toBeNull();
    expect((outer.firstElementChild as HTMLElement).style.transform).toBe('translateX(-100%)');
    expect(outer.className).toContain('overflow-hidden');
    expect(container.querySelector('[data-slot="current"]')?.className).toContain(
      'overflow-y-auto'
    );
    expect(container.querySelector('[data-slot="current"]')?.className).toContain('p-4');
  });

  it('ドラッグ開始で隣の枠を描き、確定後に消える', () => {
    const { outer, onChange } = setup();
    swipeLeft(outer);
    expect(screen.getByTestId('panel-0')).toBeTruthy();
    expect(screen.getByTestId('panel-2')).toBeTruthy();
    ptr('pointerup', outer, 150);
    act(() => {
      vi.advanceTimersByTime(TAB_SWIPE_SNAP_MS);
    });
    expect(onChange).toHaveBeenCalledWith(2);
    expect(screen.queryByTestId('panel-2')).toBeNull();
  });

  it('隣の枠にも panelClassName を付ける（切り替え先の余白が確定時に跳ねない）', () => {
    const { container, outer } = setup();
    swipeLeft(outer);
    for (const slot of ['prev', 'next']) {
      const el = container.querySelector(`[data-slot="${slot}"]`);
      expect(el?.className).toContain('p-4');
      // 隣はドラッグ中の見た目だけなので縦スクロールさせない
      expect(el?.className).toContain('overflow-hidden');
      expect(el?.className).not.toContain('overflow-y-auto');
    }
  });

  it('renderPreview があれば隣の枠はそれで描く', () => {
    const { outer } = setup({ renderPreview: (i) => <i data-testid={`pv-${i}`} /> });
    swipeLeft(outer);
    expect(screen.getByTestId('pv-2')).toBeTruthy();
    expect(screen.queryByTestId('panel-2')).toBeNull();
  });

  it('先頭では前の枠を描かない', () => {
    const { outer } = setup({ activeIndex: 0 });
    ptr('pointerdown', outer, 100);
    ptr('pointermove', outer, 150);
    expect(screen.queryByTestId('panel--1')).toBeNull();
    expect(screen.getByTestId('panel-1')).toBeTruthy();
  });

  it('スワイプ直後の click を 1 回だけ捨てる（ボタンの上から始めても誤操作しない）', () => {
    const { onClick, onChange } = setup();
    const btn = screen.getByTestId('panel-1');
    swipeLeft(btn);
    ptr('pointerup', btn, 150);
    act(() => {
      vi.advanceTimersByTime(TAB_SWIPE_SNAP_MS);
    });
    expect(onChange).toHaveBeenCalled();
    act(() => btn.click());
    expect(onClick).not.toHaveBeenCalled();
    act(() => btn.click());
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('enabled=false では切り替わらない', () => {
    const { outer, onChange } = setup({ enabled: false });
    swipeLeft(outer);
    ptr('pointerup', outer, 150);
    act(() => {
      vi.advanceTimersByTime(TAB_SWIPE_SNAP_MS);
    });
    expect(onChange).not.toHaveBeenCalled();
  });
});
