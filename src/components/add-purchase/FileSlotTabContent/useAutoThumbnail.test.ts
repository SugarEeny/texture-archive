import { renderHook } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useAutoThumbnail } from './useAutoThumbnail';
import type { FileSlot } from '../../../utils/fileUtils';

vi.mock('../../../utils/captureFrameFromFile', () => ({
  captureFrameFromFile: vi.fn().mockResolvedValue({
    file: new File(['frame'], 'thumbnail.jpg', { type: 'image/jpeg' }),
    url: 'blob:vidframe'
  })
}));

// jsdom の localStorage はメソッドが不完全なため完全実装を注入する（useVideoThumbnailOffset.test.ts と同パターン）
const makeLocalStorageMock = () => {
  let store: Record<string, string> = {};
  return {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
    clear: () => {
      store = {};
    }
  };
};
vi.stubGlobal('localStorage', makeLocalStorageMock());

vi.mock('@zip.js/zip.js', () => ({
  ZipReader: vi.fn().mockImplementation(function () {
    return {
      getEntries: vi.fn().mockResolvedValue([
        {
          filename: 'page1.jpg',
          directory: false,
          getData: vi.fn().mockResolvedValue(new Blob(['img'], { type: 'image/jpeg' }))
        }
      ]),
      close: vi.fn().mockResolvedValue(undefined)
    };
  }),
  BlobReader: vi.fn().mockImplementation(function () {
    return {};
  }),
  BlobWriter: vi.fn().mockImplementation(function () {
    return {};
  })
}));

function makeSlot(overrides: Partial<FileSlot> = {}): FileSlot {
  return {
    id: 'main',
    type: 'main',
    files: [],
    label: '',
    contentTypeId: '',
    thumbnailFile: null,
    thumbnailPreview: '',
    isThumbnailManual: false,
    ...overrides
  };
}

describe('useAutoThumbnail', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('main スロット: 画像ファイルが追加されたとき自動でサムネを設定する', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:independent');
    const onSetThumbnail = vi.fn();
    const file = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    const slot = makeSlot({ files: [file] });
    const previewUrls = new Map([['main_cover.jpg_4', 'blob:auto']]);

    renderHook(() =>
      useAutoThumbnail({ slot, previewUrls, zipContents: new Map(), onSetThumbnail })
    );
    // previewUrls 所有の URL ではなく独立生成した URL を渡すこと
    expect(onSetThumbnail).toHaveBeenCalledWith(file, 'blob:independent');
    expect(onSetThumbnail).not.toHaveBeenCalledWith(file, 'blob:auto');
  });

  it('variant スロット: 画像ファイルが追加されたとき自動でサムネを設定する（variant 解禁）', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:independent');
    const onSetThumbnail = vi.fn();
    const file = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    const slot = makeSlot({ id: 'variant_1', type: 'variant', files: [file] });
    const previewUrls = new Map([['variant_1_cover.jpg_4', 'blob:auto']]);

    renderHook(() =>
      useAutoThumbnail({ slot, previewUrls, zipContents: new Map(), onSetThumbnail })
    );
    // previewUrls 所有の URL ではなく独立生成した URL を渡すこと
    expect(onSetThumbnail).toHaveBeenCalledWith(file, 'blob:independent');
    expect(onSetThumbnail).not.toHaveBeenCalledWith(file, 'blob:auto');
  });

  it('isThumbnailManual=true のとき自動設定しない', () => {
    const onSetThumbnail = vi.fn();
    const file = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    const slot = makeSlot({ files: [file], isThumbnailManual: true });
    const previewUrls = new Map([['main_cover.jpg_4', 'blob:auto']]);

    renderHook(() =>
      useAutoThumbnail({ slot, previewUrls, zipContents: new Map(), onSetThumbnail })
    );
    expect(onSetThumbnail).not.toHaveBeenCalled();
  });

  it('thumbnailFile が設定済みのとき新しい画像で自動設定しない', () => {
    const onSetThumbnail = vi.fn();
    const existing = new File(['x'], 'existing.jpg', { type: 'image/jpeg' });
    const other = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    const slot = makeSlot({ files: [other], thumbnailFile: existing });
    const previewUrls = new Map([['main_cover.jpg_4', 'blob:auto']]);

    renderHook(() =>
      useAutoThumbnail({ slot, previewUrls, zipContents: new Map(), onSetThumbnail })
    );
    expect(onSetThumbnail).not.toHaveBeenCalled();
  });

  it('アーカイブファイルのとき: onSetThumbnail 第1引数が抽出 blob 由来の小 File（アーカイブ本体でない）', async () => {
    const onSetThumbnail = vi.fn();
    const archiveFile = new File(['BIGZIP'], 'manga.cbz', { type: 'application/zip' });
    const zipContents = new Map([
      ['main_manga.cbz_6', [{ name: 'page1.jpg', size: 100, directory: false }]]
    ]);
    const slot = makeSlot({ files: [archiveFile] });

    renderHook(() =>
      useAutoThumbnail({ slot, previewUrls: new Map(), zipContents, onSetThumbnail })
    );
    // extractAndSetThumbnail は非同期なので待つ
    await vi.waitFor(() => expect(onSetThumbnail).toHaveBeenCalled(), { timeout: 1000 });

    const [passedFile] = onSetThumbnail.mock.calls[0];
    // アーカイブ本体（6バイト）でなく、小さな画像 File
    expect(passedFile).not.toBe(archiveFile);
    expect(passedFile).toBeInstanceOf(File);
    // zip mock が返す blob は 'img' (3バイト)
    expect(passedFile.size).toBeLessThan(archiveFile.size);
    expect(passedFile.name).toBe('page1.jpg');
  });

  it('画像スロット: thumbnailPreview に usePreviewUrls 所有 URL を流用せず独立 URL を渡す', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:owned');
    const onSetThumbnail = vi.fn();
    const file = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    const slot = makeSlot({ files: [file] });
    const previewUrls = new Map([['main_cover.jpg_4', 'blob:borrowed']]);
    renderHook(() =>
      useAutoThumbnail({ slot, previewUrls, zipContents: new Map(), onSetThumbnail })
    );
    expect(onSetThumbnail).toHaveBeenCalledWith(file, 'blob:owned');
    expect(onSetThumbnail).not.toHaveBeenCalledWith(file, 'blob:borrowed');
  });

  it('スロットが空になった後に再ドロップすると auto-selection が動く', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:independent');
    const onSetThumbnail = vi.fn();
    const file = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    const previewUrls = new Map([['main_cover.jpg_4', 'blob:cover']]);
    const slotWithFile = makeSlot({ files: [file], thumbnailFile: file });
    const slotEmpty = makeSlot({ files: [], thumbnailFile: null });
    const slotRefill = makeSlot({ files: [file], thumbnailFile: null });

    const { rerender } = renderHook(
      ({ slot }: { slot: FileSlot }) =>
        useAutoThumbnail({ slot, previewUrls, zipContents: new Map(), onSetThumbnail }),
      { initialProps: { slot: slotWithFile } }
    );
    rerender({ slot: slotEmpty });
    rerender({ slot: slotRefill });
    // previewUrls 所有の URL ではなく独立生成した URL を渡すこと
    expect(onSetThumbnail).toHaveBeenCalledWith(file, 'blob:independent');
    expect(onSetThumbnail).not.toHaveBeenCalledWith(file, 'blob:cover');
  });

  it('動画ファイルが追加されたとき自動でサムネを設定する', async () => {
    const onSetThumbnail = vi.fn();
    const videoFile = new File(['data'], 'clip.mp4', { type: 'video/mp4' });
    const slot = makeSlot({ files: [videoFile] });

    renderHook(() =>
      useAutoThumbnail({ slot, previewUrls: new Map(), zipContents: new Map(), onSetThumbnail })
    );

    await vi.waitFor(() => expect(onSetThumbnail).toHaveBeenCalled(), { timeout: 1000 });
    const [passedFile, passedUrl] = onSetThumbnail.mock.calls[0];
    expect(passedFile).toBeInstanceOf(File);
    expect(passedUrl).toBe('blob:vidframe');
  });

  it('mkv の動画でもフレームからサムネを設定する', async () => {
    // mkv は MIME が空で渡ってくることが多い。判定は拡張子だけで行われる
    const onSetThumbnail = vi.fn();
    const videoFile = new File(['data'], '20240407.mkv', { type: '' });
    const slot = makeSlot({ files: [videoFile] });

    renderHook(() =>
      useAutoThumbnail({ slot, previewUrls: new Map(), zipContents: new Map(), onSetThumbnail })
    );

    await vi.waitFor(() => expect(onSetThumbnail).toHaveBeenCalled(), { timeout: 1000 });
    expect(onSetThumbnail.mock.calls[0][1]).toBe('blob:vidframe');
  });

  it('画像と動画が両方あるとき画像が優先し動画ブランチは発火しない', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:img');
    const onSetThumbnail = vi.fn();
    const imageFile = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    const videoFile = new File(['data'], 'clip.mp4', { type: 'video/mp4' });
    const slot = makeSlot({ files: [imageFile, videoFile] });
    const previewUrls = new Map([['main_cover.jpg_4', 'blob:auto']]);

    renderHook(() =>
      useAutoThumbnail({ slot, previewUrls, zipContents: new Map(), onSetThumbnail })
    );

    expect(onSetThumbnail).toHaveBeenCalledTimes(1);
    expect(onSetThumbnail).toHaveBeenCalledWith(imageFile, 'blob:img');
  });

  it('isThumbnailManual=true のとき動画でも自動設定しない', async () => {
    const onSetThumbnail = vi.fn();
    const videoFile = new File(['data'], 'clip.mp4', { type: 'video/mp4' });
    const slot = makeSlot({ files: [videoFile], isThumbnailManual: true });

    renderHook(() =>
      useAutoThumbnail({ slot, previewUrls: new Map(), zipContents: new Map(), onSetThumbnail })
    );

    // 少し待機して captureFrameFromFile が呼ばれないことを確認
    await new Promise((r) => setTimeout(r, 50));
    expect(onSetThumbnail).not.toHaveBeenCalled();
  });

  it('thumbnailFile 設定済みのとき動画でも自動設定しない', async () => {
    const onSetThumbnail = vi.fn();
    const videoFile = new File(['data'], 'clip.mp4', { type: 'video/mp4' });
    const existingThumb = new File(['thumb'], 'thumb.jpg', { type: 'image/jpeg' });
    const slot = makeSlot({ files: [videoFile], thumbnailFile: existingThumb });

    renderHook(() =>
      useAutoThumbnail({ slot, previewUrls: new Map(), zipContents: new Map(), onSetThumbnail })
    );

    await new Promise((r) => setTimeout(r, 50));
    expect(onSetThumbnail).not.toHaveBeenCalled();
  });

  // 引き継ぎ（carryover）復元の再現: 空スロットでマウントした後に
  // files と thumbnailFile が同時に流し込まれるケース
  it('マウント後に外部から thumbnailFile が入ったら動画の自動キャプチャで上書きしない', async () => {
    const onSetThumbnail = vi.fn();
    const videoFile = new File(['data'], 'clip.mp4', { type: 'video/mp4' });
    const manualThumb = new File(['frame'], 'thumbnail.jpg', { type: 'image/jpeg' });
    const emptySlot = makeSlot();
    const restoredSlot = makeSlot({
      files: [videoFile],
      thumbnailFile: manualThumb,
      thumbnailPreview: 'blob:manual-frame'
    });

    const { rerender } = renderHook(
      ({ slot }: { slot: FileSlot }) =>
        useAutoThumbnail({ slot, previewUrls: new Map(), zipContents: new Map(), onSetThumbnail }),
      { initialProps: { slot: emptySlot } }
    );
    rerender({ slot: restoredSlot });

    await new Promise((r) => setTimeout(r, 50));
    expect(onSetThumbnail).not.toHaveBeenCalled();
  });

  it('マウント後に外部から thumbnailFile が入ったら画像の自動選択で上書きしない', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:independent');
    const onSetThumbnail = vi.fn();
    const imageFile = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    const manualThumb = new File(['thumb'], 'picked.jpg', { type: 'image/jpeg' });
    const previewUrls = new Map([['main_cover.jpg_4', 'blob:auto']]);
    const emptySlot = makeSlot();
    const restoredSlot = makeSlot({ files: [imageFile], thumbnailFile: manualThumb });

    const { rerender } = renderHook(
      ({ slot }: { slot: FileSlot }) =>
        useAutoThumbnail({ slot, previewUrls, zipContents: new Map(), onSetThumbnail }),
      { initialProps: { slot: emptySlot } }
    );
    rerender({ slot: restoredSlot });

    expect(onSetThumbnail).not.toHaveBeenCalled();
  });
});
