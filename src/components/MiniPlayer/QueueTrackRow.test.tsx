import { afterEach, describe, it, expect, vi } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
import { QueueTrackRow } from './QueueTrackRow';
import { createMockAudioQueueItem } from '../../test-utils/mockAudioQueue';
import { resetRowSwipeStoreForTest } from '../../hooks/rowSwipeOpenStore';

/** タッチ端末（hover: none）かどうかを差し替える。jsdom の既定はホバーできる端末 */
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

function renderRow(over: Partial<Parameters<typeof QueueTrackRow>[0]> = {}) {
  const props = {
    item: createMockAudioQueueItem(7, 0, { fileName: '01_track.mp3', durationMs: 180000 }),
    index: 0,
    isActive: false,
    isMixed: false,
    showTrackArtist: false,
    surface: 'popover' as const,
    onPlayAt: vi.fn(),
    onRemove: vi.fn(),
    ...over
  };
  const result = render(<QueueTrackRow {...props} />);
  return { ...props, ...result };
}

describe('QueueTrackRow', () => {
  it('単一作品では番号（index + 1）を出す', () => {
    renderRow({ index: 2 });
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('再生中は番号の代わりにインジケータを出し、選択色を持つ', () => {
    renderRow({ isActive: true });
    expect(screen.getByTestId('now-playing-indicator')).toBeInTheDocument();
    expect(screen.queryByText('1')).not.toBeInTheDocument();
    const row = screen.getByTestId('mini-queue-row');
    expect(row.className).toContain('bg-primary-soft');
    expect(row.className).toContain('text-primary');
  });

  it('非再生行は選択色を持たない', () => {
    renderRow({ isActive: false });
    const row = screen.getByTestId('mini-queue-row');
    expect(row.className).not.toContain('bg-primary-soft');
  });

  it('混在キューではサムネと副行に作品名を出す', () => {
    renderRow({ isMixed: true });
    expect(screen.getByTestId('mini-queue-row-thumb')).toBeInTheDocument();
    expect(screen.getByText('作品7')).toBeInTheDocument();
  });

  it('混在 + 再生中は右側にインジケータを出す', () => {
    renderRow({ isMixed: true, isActive: true });
    expect(screen.getByTestId('now-playing-indicator')).toBeInTheDocument();
  });

  it('曲名は trackTitle 優先、無ければ拡張子を除いたファイル名', () => {
    const withTitle = renderRow({
      item: createMockAudioQueueItem(7, 0, { fileName: '01_track.mp3', trackTitle: '朝のテーマ' })
    });
    expect(screen.getByText('朝のテーマ')).toBeInTheDocument();
    withTitle.unmount();

    renderRow({ item: createMockAudioQueueItem(7, 0, { fileName: '01_track.mp3' }) });
    expect(screen.getByText('01_track')).toBeInTheDocument();
  });

  it('単一作品では showTrackArtist が true のときだけ副行にアーティストを出す', () => {
    const withArtist = renderRow({
      item: createMockAudioQueueItem(7, 0, { trackTitle: '朝のテーマ', trackArtist: '佐藤ひとし' }),
      showTrackArtist: true
    });
    expect(screen.getByText('佐藤ひとし')).toBeInTheDocument();
    withArtist.unmount();

    renderRow({
      item: createMockAudioQueueItem(7, 0, { trackTitle: '夜のテーマ', trackArtist: '佐藤ひとし' }),
      showTrackArtist: false
    });
    expect(screen.queryByText('佐藤ひとし')).not.toBeInTheDocument();
  });

  it('長さは formatMs で出し、null なら出さない', () => {
    renderRow({ item: createMockAudioQueueItem(7, 0, { durationMs: 60000 }) });
    expect(screen.getByText('1:00')).toBeInTheDocument();

    const { container } = render(
      <QueueTrackRow
        item={createMockAudioQueueItem(8, 0, { durationMs: null })}
        index={0}
        isActive={false}
        isMixed={false}
        showTrackArtist={false}
        surface='popover'
        onPlayAt={vi.fn()}
      />
    );
    expect(container.textContent).not.toMatch(/\d+:\d{2}/);
  });

  it('クリックで onPlayAt(index) が呼ばれる', () => {
    const props = renderRow({ index: 3 });
    fireEvent.click(screen.getByTestId('mini-queue-row-play'));
    expect(props.onPlayAt).toHaveBeenCalledWith(3);
  });

  it('欠番は「欠番」タグを出し、クリックしても onPlayAt は呼ばれない', () => {
    const props = renderRow({ item: createMockAudioQueueItem(7, 0, { missing: true }) });
    expect(screen.getByText('欠番')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('mini-queue-row-play'));
    expect(props.onPlayAt).not.toHaveBeenCalled();
  });

  it('surface=floating では FLOATING_HOVER、popover では hover:bg-accent を持つ（両方は持たない）', () => {
    const floating = renderRow({ surface: 'floating' });
    const floatingRow = screen.getByTestId('mini-queue-row');
    expect(floatingRow.className).toContain('hover:bg-black/[0.06]');
    expect(floatingRow.className).not.toContain('hover:bg-accent');
    floating.unmount();

    renderRow({ surface: 'popover' });
    const popoverRow = screen.getByTestId('mini-queue-row');
    expect(popoverRow.className).toContain('hover:bg-accent');
    expect(popoverRow.className).not.toContain('hover:bg-black/[0.06]');
  });

  describe('キューから削除', () => {
    it('× で onRemove(index) が呼ばれ、再生はしない', () => {
      const props = renderRow({ index: 2 });
      fireEvent.click(screen.getByRole('button', { name: 'キューから削除' }));
      expect(props.onRemove).toHaveBeenCalledWith(2);
      expect(props.onPlayAt).not.toHaveBeenCalled();
    });

    // 壊れた項目こそ外せないと困る（音声ビューアーのキュー行と同じ）
    it('欠番でも × は押せる', () => {
      const props = renderRow({ item: createMockAudioQueueItem(7, 0, { missing: true }) });
      fireEvent.click(screen.getByRole('button', { name: 'キューから削除' }));
      expect(props.onRemove).toHaveBeenCalledWith(0);
    });

    // ホバーの無い端末では透明のまま押せて誤タップで消える。タッチ端末の削除はスワイプに任せる
    it('タッチ端末では × を隠す', () => {
      renderRow();
      expect(screen.getByRole('button', { name: 'キューから削除' })).toHaveClass(
        '[@media(hover:none)]:hidden'
      );
    });

    // 専用の列を作らず、長さの位置にホバーで重ねる（行の幅を × のぶん食わない）
    it('× は長さの位置に重ね、ホバー / フォーカスで長さと入れ替える', () => {
      renderRow();
      const remove = screen.getByRole('button', { name: 'キューから削除' });
      expect(remove).toHaveClass('absolute');
      expect(screen.getByText('3:00')).toHaveClass('group-hover:invisible');
    });

    it('onRemove が無ければ長さを隠さない', () => {
      renderRow({ onRemove: undefined });
      expect(screen.getByText('3:00')).not.toHaveClass('group-hover:invisible');
    });

    it('onRemove が無ければ × を出さない', () => {
      renderRow({ onRemove: undefined });
      expect(screen.queryByRole('button', { name: 'キューから削除' })).toBeNull();
    });
  });

  describe('タッチ端末の左スワイプ', () => {
    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
      resetRowSwipeStoreForTest();
    });

    function swipeLeft(target: Element) {
      ptr('pointerdown', target, 300);
      vi.advanceTimersByTime(300);
      ptr('pointermove', target, 240);
      ptr('pointerup', target, 240);
    }

    it('左へ引くと削除ボタンが出て、押すと onRemove(index) が呼ばれ、再生はしない', () => {
      vi.useFakeTimers();
      stubHover(true);
      const props = renderRow({ index: 4 });
      swipeLeft(screen.getByTestId('mini-queue-row-play'));
      const button = screen.getByRole('button', { name: 'キューから削除 01_track' });
      // 実機ではタップの pointerdown がスワイプ直後の click 抑止を解く
      ptr('pointerdown', button, 300);
      fireEvent.click(button);
      expect(props.onRemove).toHaveBeenCalledWith(4);
      expect(props.onPlayAt).not.toHaveBeenCalled();
    });

    it('PC ではスワイプの削除ボタンを出さない', () => {
      stubHover(false);
      renderRow();
      expect(screen.queryByRole('button', { name: 'キューから削除 01_track' })).toBeNull();
    });

    it('onRemove が無ければスワイプしない', () => {
      stubHover(true);
      renderRow({ onRemove: undefined });
      expect(screen.getByTestId('mini-queue-row')).not.toHaveAttribute('data-swipe-row');
    });
  });
});
