import { createRef } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { PreviewVideo } from './PreviewVideo';
import type { ThumbnailSubject } from './resolveThumbnailChoice';

vi.mock('../../services/api', () => ({ api: { getVideoPlayback: vi.fn() } }));
import { api } from '../../services/api';

beforeEach(() => {
  vi.clearAllMocks();
  // jsdom 未実装の load() が警告を出すのを避ける
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:v'), revokeObjectURL: vi.fn() });
});

describe('PreviewVideo', () => {
  it('<video> はネイティブ controls なし・playsInline・preload=auto で、手元ファイルの URL を接続する', () => {
    const subject: ThumbnailSubject = { kind: 'file', file: new File(['x'], 'a.mp4') };
    const ref = createRef<HTMLVideoElement>();
    render(<PreviewVideo subject={subject} videoRef={ref} />);
    const video = screen.getByTestId('preview-video') as HTMLVideoElement;
    expect(ref.current).toBe(video);
    expect(video.controls).toBe(false);
    expect(video.getAttribute('playsinline')).not.toBeNull();
    expect(video.getAttribute('preload')).toBe('auto');
    expect(video.getAttribute('src')).toBe('blob:v');
  });

  it('絵の上の時刻バッジは on-art の固定色・操作帯を併せて出す', () => {
    const subject: ThumbnailSubject = { kind: 'file', file: new File(['x'], 'a.mp4') };
    render(<PreviewVideo subject={subject} videoRef={createRef()} />);
    const badge = screen.getByText('0:00.00');
    expect(badge.className).toContain('bg-on-art-scrim');
    expect(badge.className).toContain('text-on-art-fg');
    expect(screen.getByLabelText('再生位置')).toBeInTheDocument();
  });

  it('サーバー動画の取得に失敗したら理由を出す', async () => {
    vi.mocked(api.getVideoPlayback).mockRejectedValue(new Error('x'));
    render(
      <PreviewVideo
        subject={{ kind: 'serverVideo', contentId: 1, fileIndex: 0 }}
        videoRef={createRef()}
      />
    );
    await waitFor(() =>
      expect(screen.getByText('この動画は読み込めませんでした')).toBeInTheDocument()
    );
  });
});
