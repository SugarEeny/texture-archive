import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AudioNowPlayingCard } from './AudioNowPlayingCard';

const base = {
  variant: 'stack' as const,
  artworkUrl: '/t/1.jpg',
  position: { index: 10, total: 15 },
  title: '曲11',
  workTitle: 'アルバムA',
  trackBookmarkCount: 0,
  bookmarked: false,
  busy: false
};

describe('AudioNowPlayingCard', () => {
  it('曲名・作品名・位置バッジを出し、アートワークは object-contain', () => {
    render(<AudioNowPlayingCard {...base} />);
    expect(screen.getByText('曲11')).toBeInTheDocument();
    expect(screen.getByText('アルバムA')).toBeInTheDocument();
    expect(screen.getByText('11 / 15')).toBeInTheDocument();
    expect(screen.getByTestId('now-playing-art')).toHaveClass('object-contain');
  });

  it('アートワークが無ければ Music のプレースホルダ', () => {
    render(<AudioNowPlayingCard {...base} artworkUrl={null} position={null} />);
    expect(screen.getByTestId('now-playing-art-placeholder')).toBeInTheDocument();
    expect(screen.queryByText(/ \/ /)).toBeNull();
  });

  it('サークル名は渡されたときだけ出す', () => {
    const { rerender } = render(<AudioNowPlayingCard {...base} circle='音の庭工房' />);
    expect(screen.getByText(/音の庭工房/)).toBeInTheDocument();
    rerender(<AudioNowPlayingCard {...base} circle={null} />);
    expect(screen.queryByText(/音の庭工房/)).toBeNull();
  });

  it('次の曲は渡されたときだけ最下段に出す', () => {
    const { rerender } = render(
      <AudioNowPlayingCard {...base} next={{ title: '曲12', durationLabel: '1:20' }} />
    );
    expect(screen.getByText('次の曲')).toBeInTheDocument();
    expect(screen.getByText('曲12')).toBeInTheDocument();
    expect(screen.getByText('1:20')).toBeInTheDocument();
    rerender(<AudioNowPlayingCard {...base} next={null} />);
    expect(screen.queryByText('次の曲')).toBeNull();
  });

  it('ブックマーク件数は 1 以上のときだけ出す', () => {
    const { rerender } = render(<AudioNowPlayingCard {...base} trackBookmarkCount={3} />);
    expect(screen.getByText('この曲のブックマーク 3 件')).toBeInTheDocument();
    rerender(<AudioNowPlayingCard {...base} trackBookmarkCount={0} />);
    expect(screen.queryByText(/この曲のブックマーク/)).toBeNull();
  });

  it('onToggleBookmark が無ければトグルを出さず、あれば variant に応じて出す', () => {
    const { rerender } = render(<AudioNowPlayingCard {...base} />);
    expect(screen.queryByRole('button')).toBeNull();
    rerender(<AudioNowPlayingCard {...base} onToggleBookmark={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'ブックマーク' })).toBeInTheDocument();
    rerender(<AudioNowPlayingCard {...base} variant='row' onToggleBookmark={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'この曲をブックマーク' })).toBeInTheDocument();
  });

  it('row の compact はジャケットを 64px にする（既定は 112px）', () => {
    const { rerender } = render(<AudioNowPlayingCard {...base} variant='row' />);
    expect(screen.getByTestId('now-playing-art-box')).toHaveClass('size-28');
    rerender(<AudioNowPlayingCard {...base} variant='row' compact />);
    expect(screen.getByTestId('now-playing-art-box')).toHaveClass('size-16');
  });
});
