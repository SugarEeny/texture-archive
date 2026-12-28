import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { BottomSheet } from './BottomSheet';
import { CLOSE_ANIM_MS } from '../hooks/useBottomSheetDrag';
import { UnifiedModal } from './UnifiedModal';

describe('BottomSheet', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('open=true のとき children を表示する', () => {
    render(
      <BottomSheet open onOpenChange={vi.fn()}>
        <div>子要素</div>
      </BottomSheet>
    );
    expect(screen.getByText('子要素')).toBeInTheDocument();
  });

  it('open=false のとき children を表示しない', () => {
    render(
      <BottomSheet open={false} onOpenChange={vi.fn()}>
        <div>子要素</div>
      </BottomSheet>
    );
    expect(screen.queryByText('子要素')).not.toBeInTheDocument();
  });

  it('✕ ボタンでスライド後に onOpenChange(false) を呼ぶ', () => {
    const onOpenChange = vi.fn();
    render(
      <BottomSheet open onOpenChange={onOpenChange}>
        <div>子要素</div>
      </BottomSheet>
    );
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(onOpenChange).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(CLOSE_ANIM_MS));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('オーバーレイのタップでスライド後に onOpenChange(false) を呼ぶ', () => {
    const onOpenChange = vi.fn();
    render(
      <BottomSheet open onOpenChange={onOpenChange}>
        <div>子要素</div>
      </BottomSheet>
    );
    fireEvent.click(screen.getByTestId('bottom-sheet-overlay'));
    act(() => vi.advanceTimersByTime(CLOSE_ANIM_MS));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

// jsdom の history.back() は本物の非同期履歴移動なので、fake timers は使わない
describe('BottomSheet（ブラウザの戻る）', () => {
  const depth = () => (window.history.state as { __modalDepth?: number } | null)?.__modalDepth ?? 0;

  beforeEach(() => {
    window.history.pushState({}, '');
  });

  function Host() {
    const [sheetOpen, setSheetOpen] = useState(true);
    const [listOpen, setListOpen] = useState(false);
    return (
      <BottomSheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <button onClick={() => setListOpen(true)}>一覧を開く</button>
        <UnifiedModal open={listOpen} onOpenChange={setListOpen}>
          <p>ファイル一覧</p>
        </UnifiedModal>
      </BottomSheet>
    );
  }

  it('開くと履歴を 1 段積み、戻るで閉じる', async () => {
    const onOpenChange = vi.fn();
    render(
      <BottomSheet open onOpenChange={onOpenChange}>
        <div>子要素</div>
      </BottomSheet>
    );
    expect(depth()).toBe(1);

    act(() => window.history.back());

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it('上にファイル一覧（UnifiedModal）が重なっていたら、戻るで上だけ閉じる', async () => {
    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: '一覧を開く' }));
    await screen.findByText('ファイル一覧');
    expect(depth()).toBe(2);

    act(() => window.history.back());

    await waitFor(() => expect(screen.queryByText('ファイル一覧')).not.toBeInTheDocument());
    await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
    expect(screen.getByRole('button', { name: '一覧を開く' })).toBeInTheDocument();
    expect(depth()).toBe(1);
  });
});
