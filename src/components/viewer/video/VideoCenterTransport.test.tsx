import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { VideoCenterTransport } from './VideoCenterTransport';
import type { VideoTrackNav } from '../../../hooks/viewer/useVideoTrackNav';

const makeNav = (over: Partial<VideoTrackNav> = {}): VideoTrackNav => ({
  onPrev: vi.fn(),
  onNext: vi.fn(),
  prevLabel: '頭出し',
  nextLabel: '末尾へ',
  nextDisabled: false,
  ...over
});

describe('VideoCenterTransport', () => {
  it('再生/頭出し/末尾へ の3ボタンを表示する', () => {
    render(<VideoCenterTransport visible playing={false} onToggle={vi.fn()} nav={makeNav()} />);
    expect(screen.getByTitle('再生')).toBeInTheDocument();
    expect(screen.getByTitle('頭出し')).toBeInTheDocument();
    expect(screen.getByTitle('末尾へ')).toBeInTheDocument();
  });

  it('playing=true なら中央は一時停止', () => {
    render(<VideoCenterTransport visible playing onToggle={vi.fn()} nav={makeNav()} />);
    expect(screen.getByTitle('一時停止')).toBeInTheDocument();
    expect(screen.queryByTitle('再生')).toBeNull();
  });

  it('各ボタンのクリックで対応ハンドラを呼ぶ', () => {
    const onToggle = vi.fn();
    const onPrev = vi.fn();
    const onNext = vi.fn();
    render(
      <VideoCenterTransport
        visible
        playing={false}
        onToggle={onToggle}
        nav={makeNav({ onPrev, onNext })}
      />
    );
    fireEvent.click(screen.getByTitle('再生'));
    fireEvent.click(screen.getByTitle('頭出し'));
    fireEvent.click(screen.getByTitle('末尾へ'));
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onPrev).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('nav のラベルをボタンに反映する（複数ファイル時）', () => {
    render(
      <VideoCenterTransport
        visible
        playing={false}
        onToggle={vi.fn()}
        nav={makeNav({ prevLabel: '前へ', nextLabel: '次へ' })}
      />
    );
    expect(screen.getByTitle('前へ')).toBeInTheDocument();
    expect(screen.getByTitle('次へ')).toBeInTheDocument();
  });

  it('nextDisabled=true なら次へボタンが disabled', () => {
    render(
      <VideoCenterTransport
        visible
        playing={false}
        onToggle={vi.fn()}
        nav={makeNav({ nextLabel: '次へ', nextDisabled: true })}
      />
    );
    expect(screen.getByTitle('次へ')).toBeDisabled();
  });

  it('visible=false なら非表示クラス(opacity-0 / pointer-events-none)を持つ', () => {
    render(
      <VideoCenterTransport visible={false} playing={false} onToggle={vi.fn()} nav={makeNav()} />
    );
    const row = screen.getByTitle('再生').parentElement!;
    expect(row.className).toContain('opacity-0');
    expect(row.className).toContain('pointer-events-none');
  });

  it('visible=true なら表示クラス(opacity-100)を持つ', () => {
    render(<VideoCenterTransport visible playing={false} onToggle={vi.fn()} nav={makeNav()} />);
    expect(screen.getByTitle('再生').parentElement!.className).toContain('opacity-100');
  });
});
