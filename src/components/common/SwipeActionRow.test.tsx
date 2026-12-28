import { act, fireEvent, render, screen } from '@testing-library/react';
import { Trash2, Pencil } from 'lucide-react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SwipeActionRow, type SwipeAction } from './SwipeActionRow';
import { getOpenRowSwipeId, resetRowSwipeStoreForTest } from '../../hooks/rowSwipeOpenStore';
import { ViewerRotationContext } from '../../contexts/ViewerRotationContext';

function stubHover(none: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query === '(hover: none)' ? none : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    }))
  );
}
function ptr(type: string, target: Element, x: number) {
  act(() => {
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        pointerId: 1,
        pointerType: 'touch',
        clientX: x,
        clientY: 300
      })
    );
  });
}
function drag(row: Element, dist: number) {
  ptr('pointerdown', row, 300);
  vi.advanceTimersByTime(300);
  ptr('pointermove', row, 300 - dist);
  ptr('pointerup', row, 300 - dist);
}

function actionsOf(onEdit = vi.fn(), onDelete = vi.fn()): SwipeAction[] {
  return [
    { key: 'edit', icon: Pencil, label: '編集', onSelect: onEdit },
    { key: 'delete', icon: Trash2, label: '削除', tone: 'destructive', onSelect: onDelete }
  ];
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  resetRowSwipeStoreForTest();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('SwipeActionRow', () => {
  it('PC（hover あり）は素の行だけで、ボタン列も data-swipe-row も出さない', () => {
    stubHover(false);
    const onClick = vi.fn();
    const onDoubleClick = vi.fn();
    render(
      <SwipeActionRow
        actions={actionsOf()}
        onClick={onClick}
        onDoubleClick={onDoubleClick}
        data-testid='row'
      >
        中身
      </SwipeActionRow>
    );
    const row = screen.getByTestId('row');
    expect(row.hasAttribute('data-swipe-row')).toBe(false);
    expect(screen.queryByRole('button', { name: '編集' })).toBeNull();
    fireEvent.click(row);
    fireEvent.doubleClick(row);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onDoubleClick).toHaveBeenCalledTimes(1);
  });

  it('タッチでは aria-label 付きボタンが並び、閉じている間は inert', () => {
    stubHover(true);
    render(
      <SwipeActionRow actions={actionsOf()} data-testid='row'>
        中身
      </SwipeActionRow>
    );
    const row = screen.getByTestId('row');
    expect(row.hasAttribute('data-swipe-row')).toBe(true);
    const edit = document.querySelector('button[aria-label="編集"]');
    expect(edit).not.toBeNull();
    expect(edit?.getAttribute('title')).toBe('編集');
    expect(edit?.parentElement?.hasAttribute('inert')).toBe(true);
  });

  it('actions が空ならスワイプしない', () => {
    stubHover(true);
    render(
      <SwipeActionRow actions={[]} data-testid='row'>
        中身
      </SwipeActionRow>
    );
    const row = screen.getByTestId('row');
    drag(row, 80);
    expect(getOpenRowSwipeId()).toBeNull();
  });

  it('横スワイプで開き、inert が外れる', () => {
    stubHover(true);
    render(
      <SwipeActionRow actions={actionsOf()} data-testid='row'>
        中身
      </SwipeActionRow>
    );
    drag(screen.getByTestId('row'), 60);
    const strip = document.querySelector('button[aria-label="編集"]')?.parentElement;
    expect(strip?.hasAttribute('inert')).toBe(false);
    expect(strip?.style.width).toBe('88px');
  });

  it('ボタンは onSelect を呼び、行の onClick は発火せず、列は閉じる', () => {
    stubHover(true);
    const onClick = vi.fn();
    const onDelete = vi.fn();
    render(
      <SwipeActionRow actions={actionsOf(vi.fn(), onDelete)} onClick={onClick} data-testid='row'>
        中身
      </SwipeActionRow>
    );
    drag(screen.getByTestId('row'), 60);
    const button = screen.getByRole('button', { name: '削除' });
    ptr('pointerdown', button, 300);
    fireEvent.click(button);
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();
    expect(getOpenRowSwipeId()).toBeNull();
  });

  it('fullSwipeKey 指定時は引ききりでその onSelect を呼ぶ', () => {
    stubHover(true);
    const onDelete = vi.fn();
    render(
      <SwipeActionRow
        actions={actionsOf(vi.fn(), onDelete)}
        fullSwipeKey='delete'
        data-testid='row'
      >
        中身
      </SwipeActionRow>
    );
    const row = screen.getByTestId('row');
    Object.defineProperty(row, 'offsetWidth', { configurable: true, value: 400 });
    drag(row, 250);
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('fullSwipeKey が無ければ引ききりしない', () => {
    stubHover(true);
    const onDelete = vi.fn();
    render(
      <SwipeActionRow actions={actionsOf(vi.fn(), onDelete)} data-testid='row'>
        中身
      </SwipeActionRow>
    );
    const row = screen.getByTestId('row');
    Object.defineProperty(row, 'offsetWidth', { configurable: true, value: 400 });
    drag(row, 250);
    expect(onDelete).not.toHaveBeenCalled();
    expect(getOpenRowSwipeId()).not.toBeNull();
  });

  // ビューアーの CSS 擬似回転の中では、見た目の左（= 画面の上）へ引いて開く
  it('90° 回転中は画面の上へ引くと開く', () => {
    stubHover(true);
    render(
      <ViewerRotationContext.Provider value={90}>
        <SwipeActionRow actions={actionsOf()} data-testid='row'>
          中身
        </SwipeActionRow>
      </ViewerRotationContext.Provider>
    );
    const row = screen.getByTestId('row');
    const at = (type: string, y: number) =>
      act(() => {
        row.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 200,
            clientY: y
          })
        );
      });
    at('pointerdown', 300);
    vi.advanceTimersByTime(300);
    at('pointermove', 240);
    at('pointerup', 240);
    expect(getOpenRowSwipeId()).not.toBeNull();
  });

  // iOS Safari では回転した一覧に pan-y / pan-x を付けるとスクロールが止まった（実機で確認）
  it('90° 回転中は touch-action の向きを絞らない', () => {
    stubHover(true);
    const { unmount } = render(
      <SwipeActionRow actions={actionsOf()} data-testid='row'>
        中身
      </SwipeActionRow>
    );
    expect(screen.getByTestId('row')).toHaveClass('touch-pan-y');
    unmount();
    render(
      <ViewerRotationContext.Provider value={90}>
        <SwipeActionRow actions={actionsOf()} data-testid='row'>
          中身
        </SwipeActionRow>
      </ViewerRotationContext.Provider>
    );
    const row = screen.getByTestId('row');
    expect(row).toHaveClass('touch-auto');
    expect(row).not.toHaveClass('touch-pan-y');
  });
});
