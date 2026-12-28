import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { resetRowSwipeStoreForTest } from '../../../hooks/rowSwipeOpenStore';
import { ExistingArchiveEntryRow } from './ExistingArchiveEntryRow';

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

describe('ExistingArchiveEntryRow', () => {
  const imageEntry = { name: 'page01.jpg', size: 1024 };
  const nonImageEntry = { name: 'readme.txt', size: 200 };

  it('サムネ未設定時: 画像エントリをシングルクリックすると onPick が呼ばれる', async () => {
    const onPick = vi.fn();
    render(
      <ExistingArchiveEntryRow
        entry={imageEntry}
        isImage={true}
        isThumbnail={false}
        hasThumbnail={false}
        onPick={onPick}
      />
    );
    await userEvent.click(screen.getByTestId('existing-entry-row'));
    expect(onPick).toHaveBeenCalledOnce();
  });

  it('サムネ設定済み: シングルクリックでは onPick は呼ばれない', async () => {
    const onPick = vi.fn();
    render(
      <ExistingArchiveEntryRow
        entry={imageEntry}
        isImage={true}
        isThumbnail={false}
        hasThumbnail={true}
        onPick={onPick}
      />
    );
    await userEvent.click(screen.getByTestId('existing-entry-row'));
    expect(onPick).not.toHaveBeenCalled();
  });

  it('サムネ設定済み: ダブルクリックで onPick が呼ばれる（上書き）', async () => {
    const onPick = vi.fn();
    render(
      <ExistingArchiveEntryRow
        entry={imageEntry}
        isImage={true}
        isThumbnail={false}
        hasThumbnail={true}
        onPick={onPick}
      />
    );
    await userEvent.dblClick(screen.getByTestId('existing-entry-row'));
    expect(onPick).toHaveBeenCalled();
  });

  it('非画像エントリをクリックしても onPick は呼ばれない', async () => {
    const onPick = vi.fn();
    render(
      <ExistingArchiveEntryRow
        entry={nonImageEntry}
        isImage={false}
        isThumbnail={false}
        hasThumbnail={false}
        onPick={onPick}
      />
    );
    await userEvent.click(screen.getByTestId('existing-entry-row'));
    expect(onPick).not.toHaveBeenCalled();
  });

  it('isThumbnail=true のとき CheckCircle2 アイコンが表示される', () => {
    render(
      <ExistingArchiveEntryRow
        entry={imageEntry}
        isImage={true}
        isThumbnail={true}
        hasThumbnail={true}
        onPick={vi.fn()}
      />
    );
    expect(screen.getByTestId('thumbnail-inline-icon')).toBeInTheDocument();
  });

  it('isThumbnail=false のとき CheckCircle2 アイコンは表示されない', () => {
    render(
      <ExistingArchiveEntryRow
        entry={imageEntry}
        isImage={true}
        isThumbnail={false}
        hasThumbnail={false}
        onPick={vi.fn()}
      />
    );
    expect(screen.queryByTestId('thumbnail-inline-icon')).not.toBeInTheDocument();
  });
});

describe('ExistingArchiveEntryRow — タッチ端末', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    stubTouch();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const entry = { name: 'dir/page01.jpg', size: 1024 };
  const base = { entry, isImage: true, isThumbnail: false, hasThumbnail: false };

  it('タップ / ダブルタップでは onPick を呼ばない', () => {
    const onPick = vi.fn();
    render(<ExistingArchiveEntryRow {...base} onPick={onPick} />);
    const row = screen.getByTestId('existing-entry-row');
    row.click();
    row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(onPick).not.toHaveBeenCalled();
  });

  it('サムネボタンで onPick を呼ぶ。サムネ済み / 非画像ではボタンを出さない', () => {
    const onPick = vi.fn();
    const { rerender } = render(<ExistingArchiveEntryRow {...base} onPick={onPick} />);
    screen.getByRole('button', { name: 'サムネイルに設定 page01.jpg' }).click();
    expect(onPick).toHaveBeenCalledOnce();
    rerender(<ExistingArchiveEntryRow {...base} isThumbnail onPick={onPick} />);
    expect(screen.queryByRole('button')).toBeNull();
    rerender(<ExistingArchiveEntryRow {...base} isImage={false} onPick={onPick} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('onDelete / onRestore があれば削除ボタンが付き、引ききりで onDelete', () => {
    const onDelete = vi.fn();
    render(
      <ExistingArchiveEntryRow {...base} onPick={vi.fn()} onDelete={onDelete} onRestore={vi.fn()} />
    );
    expect(screen.getAllByRole('button', { name: '削除 page01.jpg' })).toHaveLength(1);
    const row = screen.getByTestId('existing-entry-row');
    Object.defineProperty(row, 'offsetWidth', { configurable: true, value: 400 });
    swipeLeft(row, 250);
    expect(onDelete).toHaveBeenCalledOnce();
  });

  it('削除予定の行はスワイプ不可で復元ボタンが出る', () => {
    const onRestore = vi.fn();
    render(
      <ExistingArchiveEntryRow
        {...base}
        isDeleted
        onPick={vi.fn()}
        onDelete={vi.fn()}
        onRestore={onRestore}
      />
    );
    expect(screen.getByTestId('existing-entry-row').hasAttribute('data-swipe-row')).toBe(false);
    screen.getByRole('button', { name: '復元 page01.jpg' }).click();
    expect(onRestore).toHaveBeenCalledOnce();
  });
});
