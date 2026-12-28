import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BookmarkListPlaybackBand } from './BookmarkListPlaybackBand';
import type { PlaybackStep } from '../../utils/bookmarkListPlayback';

const next: PlaybackStep = {
  bookmarkId: 2,
  contentId: 2,
  kind: 'audio',
  marker: 'point',
  fileIndex: 0,
  startMs: 0,
  endMs: null,
  url: '/c/2',
  title: '次の曲',
  positionLabel: '1:02.00'
};

function props(over: Partial<React.ComponentProps<typeof BookmarkListPlaybackBand>> = {}) {
  return {
    listName: 'お気に入り',
    filter: 'audio' as const,
    index: 2,
    total: 5,
    nextStep: next,
    onPrev: vi.fn(),
    onNext: vi.fn(),
    onEnd: vi.fn(),
    ...over
  };
}

function mockMobile(matches: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (q) =>
      ({
        matches,
        media: q,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
      }) as unknown as MediaQueryList
  );
}

describe('BookmarkListPlaybackBand', () => {
  afterEach(() => vi.restoreAllMocks());

  it('PC: リスト名・件数・進み具合・次の予告を出す', () => {
    render(<BookmarkListPlaybackBand {...props()} />);
    expect(screen.getByText('お気に入り')).toBeInTheDocument();
    expect(screen.getByText('全 5 件')).toBeInTheDocument();
    expect(screen.getByText('音声のみ')).toBeInTheDocument();
    expect(screen.getByText('3 / 5')).toBeInTheDocument();
    expect(screen.getByText('次：次の曲 1:02.00')).toBeInTheDocument();
  });

  it('PC: すべてなら「のみ」を出さず、最後は予告が変わる', () => {
    render(<BookmarkListPlaybackBand {...props({ filter: 'all', nextStep: null })} />);
    expect(screen.queryByText(/のみ/)).toBeNull();
    expect(screen.getByText('最後の項目です')).toBeInTheDocument();
  });

  it('前 / 次 / 終えるを通知し、先頭では前が無効', async () => {
    const p = props();
    const { rerender } = render(<BookmarkListPlaybackBand {...p} />);
    await userEvent.click(screen.getByRole('button', { name: '前の項目' }));
    await userEvent.click(screen.getByRole('button', { name: '次の項目' }));
    await userEvent.click(screen.getByRole('button', { name: '連続再生を終える' }));
    expect(p.onPrev).toHaveBeenCalled();
    expect(p.onNext).toHaveBeenCalled();
    expect(p.onEnd).toHaveBeenCalled();
    rerender(<BookmarkListPlaybackBand {...p} index={0} />);
    expect(screen.getByRole('button', { name: '前の項目' })).toBeDisabled();
  });

  it('SP: 短い進み具合を出し、予告は出さない', () => {
    mockMobile(true);
    render(<BookmarkListPlaybackBand {...props()} />);
    expect(screen.getByText('音声のみ 3/5')).toBeInTheDocument();
    expect(screen.queryByText(/次：/)).toBeNull();
  });

  it('visible=false なら隠して操作を通さない', () => {
    render(<BookmarkListPlaybackBand {...props({ visible: false })} />);
    const region = screen.getByRole('region', { name: '連続再生' });
    expect(region).toHaveClass('opacity-0', 'pointer-events-none');
  });
});
