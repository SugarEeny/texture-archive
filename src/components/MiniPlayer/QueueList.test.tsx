import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueueList } from './QueueList';
import { createMockAudioQueueItem } from '../../test-utils/mockAudioQueue';
import type { AudioQueueItem } from '../../utils/audioQueue';

const defaultQueue: AudioQueueItem[] = [
  createMockAudioQueueItem(7, 0, { fileName: '01_track.mp3' }),
  createMockAudioQueueItem(7, 1, { fileName: '02_track.mp3' })
];

function renderList(over: Partial<Parameters<typeof QueueList>[0]> = {}) {
  const props = {
    queue: defaultQueue,
    currentIndex: 0,
    isMixed: false,
    surface: 'popover' as const,
    mode: 'audio' as const,
    onPlayAt: vi.fn(),
    onRemove: vi.fn(),
    onOpenViewer: vi.fn(),
    ...over
  };
  return render(<QueueList {...props} />);
}

describe('QueueList', () => {
  it('行が queue の順に並び、currentIndex の行だけ aria-current になる', () => {
    renderList({ currentIndex: 1 });
    expect(screen.getAllByTestId('mini-queue-row')).toHaveLength(2);
    const plays = screen.getAllByTestId('mini-queue-row-play');
    expect(plays[0]).not.toHaveAttribute('aria-current');
    expect(plays[1]).toHaveAttribute('aria-current', 'true');
  });

  it('「…ビューアーを開く」行があり、クリックで onOpenViewer が呼ばれる', () => {
    const onOpenViewer = vi.fn();
    const { container } = renderList({ onOpenViewer });
    expect(screen.getByText('音楽ビューアーを開く')).toBeInTheDocument();
    expect(container.querySelector('.lucide-maximize-2')).toBeInTheDocument();
    fireEvent.click(screen.getByText('音楽ビューアーを開く'));
    expect(onOpenViewer).toHaveBeenCalled();
  });

  it("mode='video' では「動画ビューアーを開く」を出す", () => {
    renderList({ mode: 'video' });
    expect(screen.getByText('動画ビューアーを開く')).toBeInTheDocument();
  });

  it('行クリックで onPlayAt(index) が呼ばれる', () => {
    const onPlayAt = vi.fn();
    renderList({ onPlayAt });
    fireEvent.click(screen.getAllByTestId('mini-queue-row-play')[1]);
    expect(onPlayAt).toHaveBeenCalledWith(1);
  });

  it('行の × で onRemove(index) が呼ばれる', () => {
    const onRemove = vi.fn();
    renderList({ onRemove });
    fireEvent.click(screen.getAllByRole('button', { name: 'キューから削除' })[1]);
    expect(onRemove).toHaveBeenCalledWith(1);
  });

  it('マウント時に再生中の行へ scrollIntoView する', () => {
    // setup.ts が prototype へ入れた共有モックを spyOn は再ラップせずそのまま返すため、
    // 先行テストの呼び出しが残っている。この描画ぶんだけ数えるのでクリアしてから測る
    const spy = vi.spyOn(Element.prototype, 'scrollIntoView').mockClear();
    renderList({ currentIndex: 1 });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith({ block: 'nearest' });
    const calledOn = spy.mock.instances[0] as Element;
    expect(calledOn).toHaveAttribute('data-active');
  });

  it('再生中の行が無ければ scrollIntoView を呼ばない', () => {
    const spy = vi.spyOn(Element.prototype, 'scrollIntoView').mockClear();
    renderList({ currentIndex: -1 });
    expect(spy).not.toHaveBeenCalled();
  });

  it('既定は max-h-[300px]、compact では max-h-[168px] になる', () => {
    const { container } = renderList();
    expect(container.querySelector('[data-testid="mini-queue-list"]')?.className).toContain(
      'max-h-[300px]'
    );
  });

  it('compact のとき max-h-[168px] になる', () => {
    const { container } = renderList({ compact: true });
    const list = container.querySelector('[data-testid="mini-queue-list"]');
    expect(list?.className).toContain('max-h-[168px]');
    expect(list?.className).not.toContain('max-h-[300px]');
  });

  it('アーティストが割れているときだけ副行にアーティストを出す（単一作品）', () => {
    renderList({
      queue: [
        createMockAudioQueueItem(7, 0, { trackTitle: '朝', trackArtist: '佐藤ひとし' }),
        createMockAudioQueueItem(7, 1, { trackTitle: '夜', trackArtist: '田中花子' })
      ]
    });
    expect(screen.getByText('佐藤ひとし')).toBeInTheDocument();
    expect(screen.getByText('田中花子')).toBeInTheDocument();
  });

  it('全曲同じアーティストなら副行に出さない（単一作品）', () => {
    renderList({
      queue: [
        createMockAudioQueueItem(7, 0, { trackTitle: '朝', trackArtist: '佐藤ひとし' }),
        createMockAudioQueueItem(7, 1, { trackTitle: '夜', trackArtist: '佐藤ひとし' })
      ]
    });
    expect(screen.queryByText('佐藤ひとし')).not.toBeInTheDocument();
  });
});
