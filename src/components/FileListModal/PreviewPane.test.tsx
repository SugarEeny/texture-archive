import { createRef } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PreviewPane } from './PreviewPane';
import { api } from '../../services/api';
import type { ThumbnailSubject } from './resolveThumbnailChoice';

vi.mock('../../services/api', () => ({ api: { getVideoPlayback: vi.fn() } }));
vi.mock('../../utils/fileUtils', async (orig) => ({
  ...(await orig<typeof import('../../utils/fileUtils')>()),
  extractAudioCover: vi.fn().mockResolvedValue(null)
}));

beforeEach(() => {
  vi.mocked(api.getVideoPlayback).mockReturnValue(new Promise(() => {}));
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() });
});

function setup(
  subject: ThumbnailSubject | null,
  over: Partial<React.ComponentProps<typeof PreviewPane>> = {}
) {
  const detachCoverRef = { current: null as (() => string | null) | null };
  render(
    <PreviewPane
      subject={subject}
      subjectKey='k'
      videoRef={createRef()}
      detachCoverRef={detachCoverRef}
      {...over}
    />
  );
  return { detachCoverRef };
}

describe('PreviewPane', () => {
  it('何も選んでいなければ空状態「ファイルを選択」', () => {
    setup(null);
    expect(screen.getByTestId('preview-empty')).toHaveTextContent('ファイルを選択');
  });

  it('面は bg-muted', () => {
    setup(null);
    expect(screen.getByTestId('preview-empty').className).toContain('bg-muted');
  });

  it('画像: imageUrl を PreviewImage で出す', () => {
    setup({ kind: 'file', file: new File(['x'], 'a.jpg') }, { imageUrl: 'blob:pic' });
    expect(screen.getByTestId('preview-image')).toHaveAttribute('src', 'blob:pic');
  });

  it('previewUrls に無い手元画像でも preview-image に blob URL が出る', () => {
    setup({ kind: 'file', file: new File(['x'], 'a.jpg') });
    expect(screen.getByTestId('preview-image')).toHaveAttribute('src', 'blob:x');
  });

  it('imageUrl があればそれを使い object URL は作らない', () => {
    setup({ kind: 'file', file: new File(['x'], 'a.jpg') }, { imageUrl: 'blob:given' });
    expect(screen.getByTestId('preview-image')).toHaveAttribute('src', 'blob:given');
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('選択を変えると前の URL が revoke される', () => {
    const a = new File(['x'], 'a.jpg');
    const b = new File(['x'], 'b.jpg');
    let n = 0;
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => `blob:n${++n}`),
      revokeObjectURL: vi.fn()
    });
    const props = {
      subjectKey: 'k',
      videoRef: createRef<HTMLVideoElement>(),
      detachCoverRef: { current: null }
    };
    const { rerender } = render(<PreviewPane subject={{ kind: 'file', file: a }} {...props} />);
    expect(screen.getByTestId('preview-image')).toHaveAttribute('src', 'blob:n1');
    rerender(<PreviewPane subject={{ kind: 'file', file: b }} {...props} />);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:n1');
    expect(screen.getByTestId('preview-image')).toHaveAttribute('src', 'blob:n2');
  });

  it('エントリ展開中はスピナー', () => {
    setup(
      { kind: 'entry', archiveFile: new File(['x'], 'a.zip'), entryName: 'p.jpg', entrySize: 1 },
      { isExtracting: true }
    );
    expect(screen.getByTestId('preview-loading')).toBeInTheDocument();
  });

  it('動画: <video> と操作帯', () => {
    setup({ kind: 'file', file: new File(['x'], 'a.mp4') });
    expect(screen.getByTestId('preview-video')).toBeInTheDocument();
    expect(screen.getByLabelText('再生位置')).toBeInTheDocument();
  });

  it('サーバー動画も動画のプレビュー', () => {
    setup({ kind: 'serverVideo', contentId: 1, fileIndex: 0 });
    expect(screen.getByTestId('preview-video')).toBeInTheDocument();
  });

  it('音声: アイコン + <audio controls>・ジャケットを手放す関数を detachCoverRef へ登録する', () => {
    const { detachCoverRef } = setup({ kind: 'file', file: new File(['x'], 'a.mp3') });
    expect(screen.getByTestId('preview-audio')).toHaveAttribute('controls');
    expect(screen.getByTestId('preview-audio-icon')).toBeInTheDocument();
    expect(detachCoverRef.current).toBeTypeOf('function');
  });
});
