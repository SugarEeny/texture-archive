import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
import { resetRowSwipeStoreForTest } from '../../../hooks/rowSwipeOpenStore';
import { ExistingFileRow } from './ExistingFileRow';

function stubTouch() {
  resetRowSwipeStoreForTest();
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query === '(hover: none)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    }))
  );
}
function swipeLeft(row: Element, dist: number) {
  const fire = (type: string, x: number) =>
    act(() => {
      row.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: x,
          clientY: 300
        })
      );
    });
  fire('pointerdown', 300);
  vi.advanceTimersByTime(300);
  fire('pointermove', 300 - dist);
  fire('pointerup', 300 - dist);
}

const baseProps = {
  fileName: 'img.jpg',
  fileSize: 1024,
  isDeleted: false,
  onDelete: vi.fn(),
  onRestore: vi.fn()
};

describe('ExistingFileRow', () => {
  it('ファイル名を表示する', () => {
    render(<ExistingFileRow {...baseProps} />);
    expect(screen.getByText('img.jpg')).toBeInTheDocument();
  });

  it('onPick なしのとき行が cursor-pointer にならない', () => {
    const { container } = render(<ExistingFileRow {...baseProps} />);
    expect((container.firstChild as HTMLElement).className).not.toMatch(/cursor-pointer/);
  });

  it('onPick あり・hasThumbnail=false → click で onPick を呼ぶ', () => {
    const onPick = vi.fn();
    const { container } = render(
      <ExistingFileRow {...baseProps} onPick={onPick} hasThumbnail={false} />
    );
    fireEvent.click(container.firstChild!);
    expect(onPick).toHaveBeenCalledOnce();
  });

  it('onPick あり・hasThumbnail=true → click で onPick を呼ばない（既存サムネあり）', () => {
    const onPick = vi.fn();
    const { container } = render(
      <ExistingFileRow {...baseProps} onPick={onPick} hasThumbnail={true} />
    );
    fireEvent.click(container.firstChild!);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('onPick あり → dblclick は hasThumbnail に関わらず onPick を呼ぶ（上書き）', () => {
    const onPick = vi.fn();
    const { container } = render(
      <ExistingFileRow {...baseProps} onPick={onPick} hasThumbnail={true} />
    );
    fireEvent.dblClick(container.firstChild!);
    expect(onPick).toHaveBeenCalledOnce();
  });

  it('isThumbnail=true → CheckCircle（thumbnail-inline-icon）を表示する', () => {
    render(<ExistingFileRow {...baseProps} isThumbnail={true} />);
    expect(screen.getByTestId('thumbnail-inline-icon')).toBeInTheDocument();
  });

  it('isThumbnail=false → CheckCircle を表示しない', () => {
    render(<ExistingFileRow {...baseProps} isThumbnail={false} />);
    expect(screen.queryByTestId('thumbnail-inline-icon')).not.toBeInTheDocument();
  });

  it('isDeleted=true → 復元ボタンが表示される', () => {
    render(<ExistingFileRow {...baseProps} isDeleted={true} />);
    expect(screen.getByRole('button', { name: '復元 img.jpg' })).toBeInTheDocument();
  });

  it('isDeleted=false → 削除ボタンが表示される', () => {
    render(<ExistingFileRow {...baseProps} />);
    expect(screen.getByRole('button', { name: '削除 img.jpg' })).toBeInTheDocument();
  });

  it('削除ボタンクリックは親への click 伝播を止める', () => {
    const onPick = vi.fn();
    const onDelete = vi.fn();
    render(
      <ExistingFileRow {...baseProps} onPick={onPick} hasThumbnail={false} onDelete={onDelete} />
    );
    fireEvent.click(screen.getByRole('button', { name: '削除 img.jpg' }));
    expect(onDelete).toHaveBeenCalledOnce();
    expect(onPick).not.toHaveBeenCalled();
  });
});

describe('ExistingFileRow — タッチ端末', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    stubTouch();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('タップ / ダブルタップでは onPick を呼ばない', () => {
    const onPick = vi.fn();
    const { container } = render(<ExistingFileRow {...baseProps} onPick={onPick} />);
    fireEvent.click(container.firstChild!);
    fireEvent.doubleClick(container.firstChild!);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('onPick あり・サムネ未設定 → サムネ + 削除ボタン（ホバー用の削除は重複しない）', () => {
    const onPick = vi.fn();
    render(<ExistingFileRow {...baseProps} onPick={onPick} />);
    fireEvent.click(screen.getByRole('button', { name: 'サムネイルに設定 img.jpg' }));
    expect(onPick).toHaveBeenCalledOnce();
    expect(screen.getAllByRole('button', { name: '削除 img.jpg' })).toHaveLength(1);
  });

  it('サムネ済み / onPick なしは削除のみ', () => {
    const { rerender } = render(<ExistingFileRow {...baseProps} onPick={vi.fn()} isThumbnail />);
    expect(screen.queryByRole('button', { name: /サムネイルに設定/ })).toBeNull();
    expect(screen.getByRole('button', { name: '削除 img.jpg' })).toBeInTheDocument();
    rerender(<ExistingFileRow {...baseProps} />);
    expect(screen.getByRole('button', { name: '削除 img.jpg' })).toBeInTheDocument();
  });

  it('削除ボタンで onDelete', () => {
    const onDelete = vi.fn();
    render(<ExistingFileRow {...baseProps} onDelete={onDelete} />);
    fireEvent.click(screen.getByRole('button', { name: '削除 img.jpg' }));
    expect(onDelete).toHaveBeenCalledOnce();
  });

  it('引ききりで onDelete（削除予定にする）', () => {
    const onDelete = vi.fn();
    const { container } = render(<ExistingFileRow {...baseProps} onDelete={onDelete} />);
    const row = container.firstChild as HTMLElement;
    Object.defineProperty(row, 'offsetWidth', { configurable: true, value: 400 });
    swipeLeft(row, 250);
    expect(onDelete).toHaveBeenCalledOnce();
  });

  it('削除予定の行はスワイプ不可で、復元ボタンは出る', () => {
    const onDelete = vi.fn();
    const onRestore = vi.fn();
    const { container } = render(
      <ExistingFileRow {...baseProps} isDeleted onDelete={onDelete} onRestore={onRestore} />
    );
    const row = container.firstChild as HTMLElement;
    expect(row.hasAttribute('data-swipe-row')).toBe(false);
    swipeLeft(row, 250);
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '復元 img.jpg' }));
    expect(onRestore).toHaveBeenCalledOnce();
  });
});
