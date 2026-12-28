import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TrackRow } from './TrackRow';
import type { TrackFile } from '../../utils/trackList';

const file = (over: Partial<TrackFile> = {}): TrackFile => ({
  fileIndex: 0,
  fileName: '0001.mp3',
  length: 1000,
  ...over
});

const renderRow = (f: TrackFile, isAudio: boolean) =>
  render(
    <TrackRow file={f} isAudio={isAudio} displayIndex={1} isActive={false} onSeekFile={vi.fn()} />
  );

describe('TrackRow: 元の名前', () => {
  it('音声: 曲名 → 元の名前（拡張子なし）→ 保存名の順', () => {
    renderRow(file({ originalName: '夜明け.mp3' }), true);
    expect(screen.getByText('夜明け')).toBeInTheDocument();
  });

  it('音声: 曲名があれば元の名前より優先する', () => {
    renderRow(file({ trackTitle: '朝の歌', originalName: '夜明け.mp3' }), true);
    expect(screen.getByText('朝の歌')).toBeInTheDocument();
  });

  it('動画: 元の名前があればそれ（拡張子込み）、無ければ保存名', () => {
    const { unmount } = renderRow(file({ fileName: '0001.mp4', originalName: '本編.mp4' }), false);
    expect(screen.getByText('本編.mp4')).toBeInTheDocument();
    unmount();
    renderRow(file({ fileName: '0001.mp4' }), false);
    expect(screen.getByText('0001.mp4')).toBeInTheDocument();
  });
});
