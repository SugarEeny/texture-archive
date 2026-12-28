import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  canPick,
  isCurrent,
  resolveThumbnailChoice,
  MAX_RAW_THUMBNAIL_BYTES,
  TOO_LARGE_REASON
} from './resolveThumbnailChoice';

// thumbnailFile は常にサムネ画像本体。元の書庫 / 動画 / 音声を入れてはならない（旧 createThumbnailFromPreview の不変条件）
vi.mock('../../utils/zipEntry', () => ({
  extractEntryBlob: vi.fn().mockResolvedValue(new Blob(['img'], { type: 'image/jpeg' }))
}));
vi.mock('../../utils/captureVideoFrame', () => ({
  captureVideoFrame: vi.fn()
}));
vi.mock('../../services/api', () => ({
  api: {
    getVideoFrameUrl: vi.fn(
      (id: number, idx: number, ms: number) => `/v/${id}/frame?fileIndex=${idx}&t=${ms}`
    ),
    getContentPageUrl: vi.fn((id: number, page: number) => `/c/${id}/p/${page}`)
  }
}));

import { captureVideoFrame } from '../../utils/captureVideoFrame';
import { extractEntryBlob } from '../../utils/zipEntry';

let seq = 0;
beforeEach(() => {
  vi.clearAllMocks();
  seq = 0;
  vi.stubGlobal('URL', {
    createObjectURL: vi.fn(() => `blob:new-${++seq}`),
    revokeObjectURL: vi.fn()
  });
});

const bigFile = (name: string) => {
  const f = new File(['x'], name);
  Object.defineProperty(f, 'size', { value: MAX_RAW_THUMBNAIL_BYTES + 1 });
  return f;
};

describe('canPick', () => {
  it('画像・動画・音声・PDF ページ・サーバー対象は可', () => {
    expect(canPick({ kind: 'file', file: new File(['x'], 'a.jpg') }).ok).toBe(true);
    expect(canPick({ kind: 'file', file: new File(['x'], 'a.mp4') }).ok).toBe(true);
    expect(canPick({ kind: 'file', file: new File(['x'], 'a.mp3') }).ok).toBe(true);
    expect(
      canPick({
        kind: 'entry',
        archiveFile: new File(['x'], 'a.pdf'),
        entryName: 'ページ 1',
        entrySize: 0,
        pdfPage: 1
      }).ok
    ).toBe(true);
    expect(canPick({ kind: 'serverPage', contentId: 1, page: 1, entryName: 'a' }).ok).toBe(true);
    expect(canPick({ kind: 'serverVideo', contentId: 1, fileIndex: 0 }).ok).toBe(true);
  });
  it('50MB 超の生画像は不可で理由を返す・ちょうど 50MB は可', () => {
    expect(canPick({ kind: 'file', file: bigFile('a.png') })).toEqual({
      ok: false,
      reason: TOO_LARGE_REASON
    });
    const exact = new File(['x'], 'a.png');
    Object.defineProperty(exact, 'size', { value: MAX_RAW_THUMBNAIL_BYTES });
    expect(canPick({ kind: 'file', file: exact }).ok).toBe(true);
  });
  it('50MB 超のエントリは不可・50MB 超の動画は可（フレームを切り出すだけ）', () => {
    const zip = new File(['x'], 'a.zip');
    expect(
      canPick({
        kind: 'entry',
        archiveFile: zip,
        entryName: 'p.png',
        entrySize: MAX_RAW_THUMBNAIL_BYTES + 1
      })
    ).toEqual({ ok: false, reason: TOO_LARGE_REASON });
    expect(canPick({ kind: 'file', file: bigFile('a.mp4') }).ok).toBe(true);
  });
  it('画像でない形式は不可', () => {
    expect(canPick({ kind: 'file', file: new File(['x'], 'a.txt') }).ok).toBe(false);
    expect(
      canPick({
        kind: 'entry',
        archiveFile: new File(['x'], 'a.zip'),
        entryName: 'a.txt',
        entrySize: 1
      }).ok
    ).toBe(false);
  });
});

describe('isCurrent', () => {
  const f = new File(['x'], 'a.jpg');
  it('current が無ければ false', () => {
    expect(isCurrent({ kind: 'file', file: f })).toBe(false);
  });
  it('file は同じ File 参照のときだけ', () => {
    expect(isCurrent({ kind: 'file', file: f }, { file: f })).toBe(true);
    expect(isCurrent({ kind: 'file', file: f }, { file: new File(['x'], 'a.jpg') })).toBe(false);
  });
  it('entry / serverPage は entryName の一致', () => {
    const zip = new File(['x'], 'a.zip');
    expect(
      isCurrent(
        { kind: 'entry', archiveFile: zip, entryName: 'p1', entrySize: 1 },
        { entryName: 'p1' }
      )
    ).toBe(true);
    expect(
      isCurrent(
        { kind: 'entry', archiveFile: zip, entryName: 'p1', entrySize: 1 },
        { entryName: 'p2' }
      )
    ).toBe(false);
    expect(
      isCurrent({ kind: 'serverPage', contentId: 1, page: 1, entryName: 'p1' }, { entryName: 'p1' })
    ).toBe(true);
  });
  it('entrySource があれば entry は local・serverPage は server の時だけ一致する', () => {
    const zip = new File(['x'], 'a.zip');
    const entry = { kind: 'entry', archiveFile: zip, entryName: 'p1', entrySize: 1 } as const;
    const page = { kind: 'serverPage', contentId: 1, page: 1, entryName: 'p1' } as const;
    expect(isCurrent(entry, { entryName: 'p1', entrySource: 'local' })).toBe(true);
    expect(isCurrent(entry, { entryName: 'p1', entrySource: 'server' })).toBe(false);
    expect(isCurrent(page, { entryName: 'p1', entrySource: 'server' })).toBe(true);
    expect(isCurrent(page, { entryName: 'p1', entrySource: 'local' })).toBe(false);
  });
  it('serverVideo は frame.fileIndex の一致（位置は問わない）', () => {
    const s = { kind: 'serverVideo', contentId: 1, fileIndex: 2 } as const;
    expect(isCurrent(s, { frame: { fileIndex: 2, ms: 5 } })).toBe(true);
    expect(isCurrent(s, { frame: { fileIndex: 1, ms: 5 } })).toBe(false);
    expect(isCurrent(s, {})).toBe(false);
  });
});

describe('resolveThumbnailChoice', () => {
  it('image: 元の File のまま・previewUrl は毎回新しい object URL', async () => {
    const file = new File(['IMG'], 'cover.jpg', { type: 'image/jpeg' });
    const a = await resolveThumbnailChoice({ kind: 'file', file });
    const b = await resolveThumbnailChoice({ kind: 'file', file });
    expect(a).toMatchObject({ kind: 'file', file, previewUrl: 'blob:new-1' });
    expect(b).toMatchObject({ previewUrl: 'blob:new-2' });
  });

  it('50MB 超の画像は null', async () => {
    expect(await resolveThumbnailChoice({ kind: 'file', file: bigFile('a.png') })).toBeNull();
  });

  it('entry: blob あり → 書庫でなく抽出 blob 由来の File・再展開しない', async () => {
    const archiveFile = new File(['BIGZIP_DATA'], 'manga.cbz');
    const blob = new Blob(['img'], { type: 'image/jpeg' });
    const r = await resolveThumbnailChoice({
      kind: 'entry',
      archiveFile,
      entryName: 'page1.jpg',
      entrySize: 3,
      blob
    });
    expect(r).toMatchObject({ kind: 'file', entryName: 'page1.jpg', previewUrl: 'blob:new-1' });
    if (r?.kind !== 'file') throw new Error('unexpected');
    expect(r.file).not.toBe(archiveFile);
    expect(r.file.size).toBe(blob.size);
    expect(r.file.name).toBe('page1.jpg');
    expect(extractEntryBlob).not.toHaveBeenCalled();
  });

  it('entry: blob なし → extractEntryBlob で展開（pdfPage も渡す）', async () => {
    const archiveFile = new File(['BIGZIP_DATA'], 'a.pdf');
    const r = await resolveThumbnailChoice({
      kind: 'entry',
      archiveFile,
      entryName: 'ページ 2',
      entrySize: 0,
      pdfPage: 2
    });
    expect(extractEntryBlob).toHaveBeenCalledWith(archiveFile, {
      name: 'ページ 2',
      size: 0,
      pdfPage: 2
    });
    expect(r).toMatchObject({ kind: 'file', entryName: 'ページ 2' });
  });

  it('entry: 展開に失敗したら null', async () => {
    vi.mocked(extractEntryBlob).mockRejectedValueOnce(new Error('boom'));
    const r = await resolveThumbnailChoice({
      kind: 'entry',
      archiveFile: new File(['x'], 'a.zip'),
      entryName: 'p.jpg',
      entrySize: 1
    });
    expect(r).toBeNull();
  });

  it('video: キャプチャした画像 File を返し、動画本体は入れない', async () => {
    const videoFile = new File(['VIDEO_DATA_LARGE'], 'movie.mp4');
    const thumb = new File(['CANVAS'], 'thumbnail.jpg', { type: 'image/jpeg' });
    vi.mocked(captureVideoFrame).mockResolvedValueOnce({ file: thumb, url: 'blob:cap' });
    const video = {} as HTMLVideoElement;
    const r = await resolveThumbnailChoice({ kind: 'file', file: videoFile }, { video });
    expect(captureVideoFrame).toHaveBeenCalledWith(video);
    expect(r).toEqual({ kind: 'file', file: thumb, previewUrl: 'blob:cap' });
  });

  it('video: video 要素が無い / キャプチャ失敗は null', async () => {
    const f = new File(['x'], 'm.mp4');
    expect(await resolveThumbnailChoice({ kind: 'file', file: f })).toBeNull();
    vi.mocked(captureVideoFrame).mockResolvedValueOnce(null);
    expect(
      await resolveThumbnailChoice({ kind: 'file', file: f }, { video: {} as HTMLVideoElement })
    ).toBeNull();
  });

  it('audio: cover blob 由来の File を返し、音声本体は入れない', async () => {
    const audio = new File(['AUDIO_DATA_LARGE'], 'music.mp3');
    const coverBlob = new Blob(['COVER'], { type: 'image/jpeg' });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ blob: () => Promise.resolve(coverBlob) }));
    const r = await resolveThumbnailChoice(
      { kind: 'file', file: audio },
      { detachCover: () => 'blob:cover' }
    );
    if (r?.kind !== 'file') throw new Error('unexpected');
    expect(r.file).not.toBe(audio);
    expect(r.file.size).toBe(coverBlob.size);
    expect(r.previewUrl).toBe('blob:cover');
  });

  it('audio: カバーが無ければ null', async () => {
    expect(
      await resolveThumbnailChoice(
        { kind: 'file', file: new File(['x'], 'a.mp3') },
        { detachCover: () => null }
      )
    ).toBeNull();
  });

  it('serverPage: ページ番号・entryName・ページ URL', async () => {
    const r = await resolveThumbnailChoice({
      kind: 'serverPage',
      contentId: 5,
      page: 3,
      entryName: 'p3.jpg'
    });
    expect(r).toEqual({ kind: 'serverPage', page: 3, entryName: 'p3.jpg', previewUrl: '/c/5/p/3' });
  });

  it('serverVideo: ms は Math.round で整数化し previewUrl は getVideoFrameUrl', async () => {
    const r = await resolveThumbnailChoice(
      { kind: 'serverVideo', contentId: 9, fileIndex: 1 },
      { currentTimeSec: 12.3456 }
    );
    expect(r).toEqual({
      kind: 'serverFrame',
      fileIndex: 1,
      ms: 12346,
      previewUrl: '/v/9/frame?fileIndex=1&t=12346'
    });
  });

  it('serverVideo: fps が分かれば表示中フレームの先頭 ms を送り previewUrl も同じ ms', async () => {
    const r = await resolveThumbnailChoice(
      { kind: 'serverVideo', contentId: 9, fileIndex: 1 },
      { currentTimeSec: 0.1234, fps: 30 }
    );
    expect(r).toEqual({
      kind: 'serverFrame',
      fileIndex: 1,
      ms: 100,
      previewUrl: '/v/9/frame?fileIndex=1&t=100'
    });
  });

  it('serverVideo: 位置が分からなければ null', async () => {
    expect(
      await resolveThumbnailChoice({ kind: 'serverVideo', contentId: 9, fileIndex: 1 })
    ).toBeNull();
    expect(
      await resolveThumbnailChoice(
        { kind: 'serverVideo', contentId: 9, fileIndex: 1 },
        { currentTimeSec: NaN }
      )
    ).toBeNull();
  });
});
