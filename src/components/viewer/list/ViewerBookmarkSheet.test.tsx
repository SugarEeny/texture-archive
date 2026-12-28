import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerBookmarkSheet } from './ViewerBookmarkSheet';
import { ViewerBookmarkDetail } from './ViewerBookmarkDetail';
import { makeBookmarkEntry } from '../../../test-utils/makeBookmarkEntry';
import { CLOSE_ANIM_MS } from '../../../hooks/useBottomSheetDrag';

function setup(over: { open?: boolean; entry?: ReturnType<typeof makeBookmarkEntry> | null } = {}) {
  const onClose = vi.fn();
  const onGoto = vi.fn();
  const entry = over.entry === undefined ? makeBookmarkEntry({ comment: '本文' }) : over.entry;
  // 骨組み（ViewerBookmarkSplitLayout）と同じく、行が消えたら（entry null）開かない
  render(
    <ViewerBookmarkSheet
      open={(over.open ?? true) && entry != null}
      title='ブックマークの詳細'
      onClose={onClose}
    >
      {({ requestClose, grabHandlers }) =>
        entry && (
          <ViewerBookmarkDetail
            entry={entry}
            layout='sheet'
            onClose={requestClose}
            grabHandlers={grabHandlers}
            onGoto={onGoto}
            onEdit={vi.fn()}
            onDelete={vi.fn()}
          />
        )
      }
    </ViewerBookmarkSheet>
  );
  return { onClose, onGoto };
}

describe('ViewerBookmarkSheet', () => {
  it('開いていれば sheet 配置の詳細を出す', () => {
    setup();
    expect(screen.getByText('本文')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'このページへ移動' })).toHaveClass('h-11');
  });

  it('閉じていれば何も描かない', () => {
    setup({ open: false });
    expect(screen.queryByText('本文')).toBeNull();
  });

  it('entry が null（行が消えた）なら開いていても描かない', () => {
    setup({ entry: null });
    expect(screen.queryByTestId('unified-modal-content')).toBeNull();
  });

  it('ギャラリー（z-70）より手前の stacked 層で、下端に密着した面が下から滑って出る', () => {
    setup();
    expect(screen.getByTestId('unified-modal-viewport')).toHaveClass('z-[74]');
    const content = screen.getByTestId('unified-modal-content');
    expect(content).toHaveClass('fixed', 'inset-x-0', 'bottom-0', 'bg-transparent', 'border-0');
    const panel = screen.getByTestId('bookmark-sheet-panel');
    expect(panel).toHaveClass('animate-[bottom-sheet-in_300ms_ease]', 'rounded-t-xl', 'bg-card');
    expect(panel.style.transform).toBe('translateY(0px)');
  });

  describe('閉じる（下へ滑らせてから onClose）', () => {
    afterEach(() => vi.useRealTimers());

    it('閉じるボタンは滑り終わってから onClose', () => {
      vi.useFakeTimers();
      const { onClose } = setup();
      fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
      expect(onClose).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(CLOSE_ANIM_MS));
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('Esc も滑らせてから onClose', () => {
      vi.useFakeTimers();
      const { onClose } = setup();
      fireEvent.keyDown(screen.getByTestId('unified-modal-content'), { key: 'Escape' });
      expect(onClose).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(CLOSE_ANIM_MS));
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('掴み棒 + 見出しの段を大きく下へドラッグすると閉じる', () => {
      vi.useFakeTimers();
      const { onClose } = setup();
      const grab = screen.getByTestId('bookmark-sheet-grab');
      fireEvent.pointerDown(grab, { clientY: 100, pointerId: 1 });
      fireEvent.pointerMove(grab, { clientY: 500, pointerId: 1 });
      expect(screen.getByTestId('bookmark-sheet-panel').style.transform).toBe('translateY(400px)');
      fireEvent.pointerUp(grab, { clientY: 500, pointerId: 1 });
      act(() => vi.advanceTimersByTime(CLOSE_ANIM_MS));
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('少しのドラッグは元の位置へ戻り閉じない', () => {
      vi.useFakeTimers();
      const { onClose } = setup();
      const grab = screen.getByTestId('bookmark-sheet-grab');
      fireEvent.pointerDown(grab, { clientY: 100, pointerId: 1 });
      fireEvent.pointerMove(grab, { clientY: 130, pointerId: 1 });
      fireEvent.pointerUp(grab, { clientY: 130, pointerId: 1 });
      act(() => vi.advanceTimersByTime(CLOSE_ANIM_MS));
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByTestId('bookmark-sheet-panel').style.transform).toBe('translateY(0px)');
    });

    it('閉じるボタンを押してもドラッグは始まらない', () => {
      setup();
      fireEvent.pointerDown(screen.getByRole('button', { name: '閉じる' }), { clientY: 100 });
      fireEvent.pointerMove(screen.getByTestId('bookmark-sheet-grab'), { clientY: 400 });
      expect(screen.getByTestId('bookmark-sheet-panel').style.transform).toBe('translateY(0px)');
    });
  });

  it('移動ボタンはすぐ onGoto を呼ぶ', async () => {
    const { onGoto, onClose } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'このページへ移動' }));
    expect(onGoto).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
