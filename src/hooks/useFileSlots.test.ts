import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useFileSlots } from './useFileSlots';
import { NON_IMAGE_ZIP_GUIDE } from '../utils/nonImageZipGuide';
import { createMockCollectedSlotFiles } from '../test-utils/mockFileSlot';

vi.mock('@zip.js/zip.js', () => ({
  ZipReader: vi.fn(),
  BlobReader: class {
    constructor(_blob: Blob) {}
  }
}));

const makeFile = (name: string, size = 1024) => new File(['x'.repeat(size)], name, { type: '' });

const defaultParams = {
  contentTypeId: '',
  masterData: null,
  setError: vi.fn<(error: string | null) => void>()
};

describe('useFileSlots - 初期状態', () => {
  it('main スロットが1つ存在する', () => {
    const { result } = renderHook(() => useFileSlots(defaultParams));
    expect(result.current.fileSlots).toHaveLength(1);
    expect(result.current.fileSlots[0].type).toBe('main');
    expect(result.current.fileSlots[0].id).toBe('main');
  });

  it('selectedSlotId が main である', () => {
    const { result } = renderHook(() => useFileSlots(defaultParams));
    expect(result.current.selectedSlotId).toBe('main');
  });

  it('previewUrls / zipContents が空', () => {
    const { result } = renderHook(() => useFileSlots(defaultParams));
    expect(result.current.previewUrls.size).toBe(0);
    expect(result.current.zipContents.size).toBe(0);
  });
});

describe('useFileSlots - addVariantSlot', () => {
  it('variant スロットが追加される', () => {
    const { result } = renderHook(() => useFileSlots(defaultParams));
    act(() => {
      result.current.addVariantSlot();
    });
    expect(result.current.fileSlots).toHaveLength(2);
    expect(result.current.fileSlots[1].type).toBe('variant');
  });

  it('追加したスロットが選択される', () => {
    const { result } = renderHook(() => useFileSlots(defaultParams));
    act(() => {
      result.current.addVariantSlot();
    });
    expect(result.current.selectedSlotId).toBe(result.current.fileSlots[1].id);
  });

  it('複数の variant を追加できる', () => {
    const { result } = renderHook(() => useFileSlots(defaultParams));
    act(() => {
      result.current.addVariantSlot();
      result.current.addVariantSlot();
    });
    expect(result.current.fileSlots).toHaveLength(3);
  });
});

describe('useFileSlots - removeSlot', () => {
  it('variant スロットを削除できる', () => {
    const { result } = renderHook(() => useFileSlots(defaultParams));
    act(() => {
      result.current.addVariantSlot();
    });
    const variantId = result.current.fileSlots[1].id;
    act(() => {
      result.current.removeSlot(variantId);
    });
    expect(result.current.fileSlots).toHaveLength(1);
    expect(result.current.fileSlots[0].type).toBe('main');
  });

  it('削除されたスロットが選択されていた場合 main に戻る', () => {
    const { result } = renderHook(() => useFileSlots(defaultParams));
    act(() => {
      result.current.addVariantSlot();
    });
    const variantId = result.current.fileSlots[1].id;
    // variant が選択されている状態で削除
    expect(result.current.selectedSlotId).toBe(variantId);
    act(() => {
      result.current.removeSlot(variantId);
    });
    expect(result.current.selectedSlotId).toBe('main');
  });
});

describe('useFileSlots - updateSlot', () => {
  it('スロットのラベルを更新できる', () => {
    const { result } = renderHook(() => useFileSlots(defaultParams));
    act(() => {
      result.current.updateSlot('main', { label: 'main_label' });
    });
    expect(result.current.fileSlots[0].label).toBe('main_label');
  });

  it('存在しない slotId は無視される', () => {
    const { result } = renderHook(() => useFileSlots(defaultParams));
    act(() => {
      result.current.updateSlot('nonexistent', { label: 'test' });
    });
    expect(result.current.fileSlots[0].label).toBe('');
  });
});

describe('useFileSlots - handleFileDrop', () => {
  let setError: (error: string | null) => void;
  beforeEach(() => {
    setError = vi.fn<(error: string | null) => void>();
  });

  it('ファイルが追加される', () => {
    const { result } = renderHook(() => useFileSlots({ ...defaultParams, setError }));
    const file = makeFile('image.png');
    act(() => {
      result.current.handleFileDrop('main', [file]);
    });
    expect(result.current.fileSlots[0].files).toHaveLength(1);
    expect(result.current.fileSlots[0].files[0].name).toBe('image.png');
  });

  it('同名ファイルは追加されない（重複排除）', () => {
    const { result } = renderHook(() => useFileSlots({ ...defaultParams, setError }));
    const file = makeFile('image.png');
    act(() => {
      result.current.handleFileDrop('main', [file]);
    });
    act(() => {
      result.current.handleFileDrop('main', [makeFile('image.png')]);
    });
    expect(result.current.fileSlots[0].files).toHaveLength(1);
    expect(setError).toHaveBeenCalledWith('選択されたファイルは既に追加されています');
  });

  it('空のファイルリストは無視される', () => {
    const { result } = renderHook(() => useFileSlots({ ...defaultParams, setError }));
    act(() => {
      result.current.handleFileDrop('main', []);
    });
    expect(result.current.fileSlots[0].files).toHaveLength(0);
  });

  it('存在しないスロットへのドロップは無視される', () => {
    const { result } = renderHook(() => useFileSlots({ ...defaultParams, setError }));
    act(() => {
      result.current.handleFileDrop('nonexistent', [makeFile('image.png')]);
    });
    expect(result.current.fileSlots[0].files).toHaveLength(0);
  });

  it('非アーカイブコンテンツタイプで異なる種類のファイルは拒否される', () => {
    const { result } = renderHook(() =>
      useFileSlots({
        contentTypeId: 'music',
        masterData: null,
        setError
      })
    );
    act(() => {
      // 画像と音声を同時にドロップ → 種類が混在
      result.current.handleFileDrop('main', [makeFile('image.png'), makeFile('track.mp3')]);
    });
    expect(result.current.fileSlots[0].files).toHaveLength(0);
    expect(setError).toHaveBeenCalledWith('種類の異なるファイルを同時に追加することはできません');
  });

  it('既存ファイルと種類が異なるファイルは拒否される', () => {
    const { result } = renderHook(() =>
      useFileSlots({
        contentTypeId: 'music',
        masterData: null,
        setError
      })
    );
    act(() => {
      result.current.handleFileDrop('main', [makeFile('track.mp3')]);
    });
    act(() => {
      result.current.handleFileDrop('main', [makeFile('image.png')]);
    });
    expect(result.current.fileSlots[0].files).toHaveLength(1);
    expect(setError).toHaveBeenCalledWith(
      expect.stringContaining('以外のファイルを追加できません')
    );
  });
});

// 1 スロットに手元ファイルと作品ファイル（束）を混ぜない不変条件
describe('useFileSlots - collectedFiles との排他', () => {
  it('collectedFiles を持つスロットへ手元ファイルをドロップすると collectedFiles が外れる', () => {
    const { result } = renderHook(() => useFileSlots(defaultParams));
    act(() => {
      result.current.updateSlot('main', { collectedFiles: createMockCollectedSlotFiles() });
    });
    expect(result.current.fileSlots[0].collectedFiles).toBeDefined();

    act(() => {
      result.current.handleFileDrop('main', [makeFile('image.png')]);
    });
    expect(result.current.fileSlots[0].collectedFiles).toBeUndefined();
    expect(result.current.fileSlots[0].files).toHaveLength(1);
  });

  it('clearSlotFiles でも collectedFiles が外れる', () => {
    const { result } = renderHook(() => useFileSlots(defaultParams));
    act(() => {
      result.current.updateSlot('main', { collectedFiles: createMockCollectedSlotFiles() });
    });

    act(() => {
      result.current.clearSlotFiles('main');
    });
    expect(result.current.fileSlots[0].collectedFiles).toBeUndefined();
  });
});

describe('useFileSlots - handleVariantDropZoneDrop', () => {
  it('差分ドロップゾーンへのドロップでファイル入りのスロットが追加される', () => {
    const { result } = renderHook(() => useFileSlots(defaultParams));
    const file = makeFile('patch.zip');

    // DragEvent を模倣するオブジェクトを作成
    const mockEvent = {
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
      dataTransfer: { files: [file] as unknown as FileList }
    } as unknown as React.DragEvent;

    act(() => {
      result.current.handleVariantDropZoneDrop(mockEvent);
    });

    // スロットが追加されている
    expect(result.current.fileSlots).toHaveLength(2);
    const variantSlot = result.current.fileSlots[1];
    expect(variantSlot.type).toBe('variant');

    // ファイルが直接入っている（空スロットではない）
    expect(variantSlot.files).toHaveLength(1);
    expect(variantSlot.files[0].name).toBe('patch.zip');
  });

  it('差分ドロップゾーンへのドロップで追加したスロットが選択される', () => {
    const { result } = renderHook(() => useFileSlots(defaultParams));
    const file = makeFile('patch.zip');
    const mockEvent = {
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
      dataTransfer: { files: [file] as unknown as FileList }
    } as unknown as React.DragEvent;

    act(() => {
      result.current.handleVariantDropZoneDrop(mockEvent);
    });

    const variantId = result.current.fileSlots[1].id;
    expect(result.current.selectedSlotId).toBe(variantId);
  });

  it('ファイルなしのドロップは無視される', () => {
    const { result } = renderHook(() => useFileSlots(defaultParams));
    const mockEvent = {
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
      dataTransfer: { files: [] as unknown as FileList }
    } as unknown as React.DragEvent;

    act(() => {
      result.current.handleVariantDropZoneDrop(mockEvent);
    });

    expect(result.current.fileSlots).toHaveLength(1);
  });
});

describe('useFileSlots - onSlotEmpty コールバック', () => {
  it('main スロットの最後のファイルを削除すると onSlotEmpty が "main" で呼ばれる', () => {
    const onSlotEmpty = vi.fn();
    const { result } = renderHook(() => useFileSlots({ ...defaultParams, onSlotEmpty }));
    act(() => {
      result.current.handleFileDrop('main', [makeFile('a.png')]);
    });
    act(() => {
      result.current.removeFile('main', 0);
    });
    expect(onSlotEmpty).toHaveBeenCalledWith('main');
  });

  it('variant スロットの最後のファイルを削除すると onSlotEmpty がそのスロット ID で呼ばれる', () => {
    const onSlotEmpty = vi.fn();
    const { result } = renderHook(() => useFileSlots({ ...defaultParams, onSlotEmpty }));
    act(() => {
      result.current.addVariantSlot();
    });
    const variantId = result.current.fileSlots[1].id;
    act(() => {
      result.current.handleFileDrop(variantId, [makeFile('patch.zip')]);
    });
    act(() => {
      result.current.removeFile(variantId, 0);
    });
    expect(onSlotEmpty).toHaveBeenCalledWith(variantId);
  });

  it('ファイルが残っている場合は onSlotEmpty が呼ばれない', () => {
    const onSlotEmpty = vi.fn();
    const { result } = renderHook(() => useFileSlots({ ...defaultParams, onSlotEmpty }));
    act(() => {
      result.current.handleFileDrop('main', [makeFile('a.png'), makeFile('b.png')]);
    });
    act(() => {
      result.current.removeFile('main', 0);
    });
    expect(onSlotEmpty).not.toHaveBeenCalled();
  });
});

describe('useFileSlots - removeFile', () => {
  it('指定したインデックスのファイルが削除される', () => {
    const { result } = renderHook(() => useFileSlots(defaultParams));
    act(() => {
      result.current.handleFileDrop('main', [makeFile('a.png'), makeFile('b.png')]);
    });
    act(() => {
      result.current.removeFile('main', 0);
    });
    expect(result.current.fileSlots[0].files).toHaveLength(1);
    expect(result.current.fileSlots[0].files[0].name).toBe('b.png');
  });

  it('最後のファイルを削除するとスロットが空になる', () => {
    const { result } = renderHook(() => useFileSlots(defaultParams));
    act(() => {
      result.current.handleFileDrop('main', [makeFile('a.png')]);
    });
    act(() => {
      result.current.removeFile('main', 0);
    });
    expect(result.current.fileSlots[0].files).toHaveLength(0);
  });

  it('最後のファイルを削除すると label がリセットされる', () => {
    const { result } = renderHook(() => useFileSlots(defaultParams));
    act(() => {
      result.current.handleFileDrop('main', [makeFile('a.png')]);
      result.current.updateSlot('main', { label: 'my-label' });
    });
    act(() => {
      result.current.removeFile('main', 0);
    });
    expect(result.current.fileSlots[0].label).toBe('');
  });

  it('差分スロットで最後のファイルを削除すると contentTypeId がリセットされる', () => {
    const { result } = renderHook(() => useFileSlots(defaultParams));
    act(() => {
      result.current.addVariantSlot();
    });
    const variantId = result.current.fileSlots[1].id;
    act(() => {
      result.current.handleFileDrop(variantId, [makeFile('a.png')]);
      result.current.updateSlot(variantId, { label: 'patch', contentTypeId: 'manga' });
    });
    act(() => {
      result.current.removeFile(variantId, 0);
    });
    const variantSlot = result.current.fileSlots.find((s) => s.id === variantId)!;
    expect(variantSlot.label).toBe('');
    expect(variantSlot.contentTypeId).toBe('');
  });

  // 動画キャプチャ由来のサムネは thumbnailFile !== 削除ファイル のため
  // 「削除ファイル === サムネ」判定では消えない。空スロットに残留させない
  it('最後のファイルを削除するとサムネイル状態もクリアされる（サムネが別 File でも）', () => {
    const { result } = renderHook(() => useFileSlots(defaultParams));
    const capturedThumb = makeFile('thumbnail.jpg', 10);
    act(() => {
      result.current.handleFileDrop('main', [makeFile('clip.mp4')]);
    });
    act(() => {
      result.current.updateSlot('main', {
        thumbnailFile: capturedThumb,
        thumbnailPreview: 'blob:frame',
        thumbnailEntryName: 'frame.jpg',
        isThumbnailManual: true
      });
    });
    act(() => {
      result.current.removeFile('main', 0);
    });
    const mainSlot = result.current.fileSlots[0];
    expect(mainSlot.files).toHaveLength(0);
    expect(mainSlot.thumbnailFile).toBeNull();
    expect(mainSlot.thumbnailPreview).toBe('');
    expect(mainSlot.thumbnailEntryName).toBeUndefined();
    expect(mainSlot.isThumbnailManual).toBe(false);
  });

  it('ファイルが残っている場合はサムネイル状態がクリアされない', () => {
    const { result } = renderHook(() => useFileSlots(defaultParams));
    const capturedThumb = makeFile('thumbnail.jpg', 10);
    act(() => {
      result.current.handleFileDrop('main', [makeFile('a.mp4'), makeFile('b.mp4')]);
    });
    act(() => {
      result.current.updateSlot('main', {
        thumbnailFile: capturedThumb,
        thumbnailPreview: 'blob:frame'
      });
    });
    act(() => {
      result.current.removeFile('main', 1);
    });
    const mainSlot = result.current.fileSlots[0];
    expect(mainSlot.thumbnailFile).toBe(capturedThumb);
    expect(mainSlot.thumbnailPreview).toBe('blob:frame');
  });

  it('ファイルが残っている場合は label / contentTypeId がリセットされない', () => {
    const { result } = renderHook(() => useFileSlots(defaultParams));
    act(() => {
      result.current.addVariantSlot();
    });
    const variantId = result.current.fileSlots[1].id;
    act(() => {
      result.current.handleFileDrop(variantId, [makeFile('a.png'), makeFile('b.png')]);
      result.current.updateSlot(variantId, { label: 'keep', contentTypeId: 'manga' });
    });
    act(() => {
      result.current.removeFile(variantId, 0);
    });
    const variantSlot = result.current.fileSlots.find((s) => s.id === variantId)!;
    expect(variantSlot.label).toBe('keep');
    expect(variantSlot.contentTypeId).toBe('manga');
  });
});

describe('useFileSlots - handleFileDrop アーカイブ内容チェック', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('manga スロットへ cbz（全エントリ画像）ドロップ → 追加成功', async () => {
    const { ZipReader } = await import('@zip.js/zip.js');
    vi.mocked(ZipReader).mockImplementation(function () {
      return {
        getEntries: vi.fn().mockResolvedValue([
          { filename: 'image01.jpg', directory: false },
          { filename: 'image02.png', directory: false }
        ]),
        close: vi.fn().mockResolvedValue(undefined)
      };
    } as never);

    // archiveTypeAssignments は { contentTypeId, archiveTypeId } の配列
    const masterData = {
      archiveTypeAssignments: [{ contentTypeId: 'manga', archiveTypeId: 'cbz' }]
    };
    const setError = vi.fn();
    const { result } = renderHook(() =>
      useFileSlots({ contentTypeId: 'manga', masterData: masterData as never, setError })
    );

    await act(async () => {
      await result.current.handleFileDrop('main', [makeFile('comic.cbz')]);
    });

    // setError(null) はリセット呼び出しなので許容、エラー文字列が渡らないことを確認
    expect(setError).not.toHaveBeenCalledWith(expect.any(String));
    expect(result.current.fileSlots[0].files).toHaveLength(1);
  });

  it('manga スロットへ cbz（非画像エントリあり）ドロップ → エラー・ファイル追加なし', async () => {
    const { ZipReader } = await import('@zip.js/zip.js');
    vi.mocked(ZipReader).mockImplementation(function () {
      return {
        getEntries: vi.fn().mockResolvedValue([
          { filename: 'image01.jpg', directory: false },
          { filename: 'readme.txt', directory: false }
        ]),
        close: vi.fn().mockResolvedValue(undefined)
      };
    } as never);

    const masterData = {
      archiveTypeAssignments: [{ contentTypeId: 'manga', archiveTypeId: 'cbz' }]
    };
    const setError = vi.fn();
    const { result } = renderHook(() =>
      useFileSlots({ contentTypeId: 'manga', masterData: masterData as never, setError })
    );

    await act(async () => {
      await result.current.handleFileDrop('main', [makeFile('comic.cbz')]);
    });

    expect(setError).toHaveBeenCalledWith(NON_IMAGE_ZIP_GUIDE);
    expect(result.current.fileSlots[0].files).toHaveLength(0);
  });

  it('manga スロットへ cbr ドロップ → エントリチェックなし（読めないフォーマット）で追加成功', async () => {
    const masterData = {
      archiveTypeAssignments: [
        { contentTypeId: 'manga', archiveTypeId: 'cbz' },
        { contentTypeId: 'manga', archiveTypeId: 'cbr' }
      ]
    };
    const setError = vi.fn();
    const { result } = renderHook(() =>
      useFileSlots({ contentTypeId: 'manga', masterData: masterData as never, setError })
    );

    await act(async () => {
      await result.current.handleFileDrop('main', [makeFile('comic.cbr')]);
    });

    // cbr は isReadableArchive=false なのでエントリチェックをスキップ → エラーなし・ファイル追加
    expect(setError).not.toHaveBeenCalledWith(expect.any(String));
    expect(result.current.fileSlots[0].files).toHaveLength(1);
  });
});

describe('useFileSlots - handleVariantDropZoneDrop バリデーション', () => {
  it('画像 + 音声 混在ドロップ → エラー・スロット追加なし', () => {
    const setError = vi.fn();
    const masterData = { archiveTypeAssignments: [] };
    const { result } = renderHook(() =>
      useFileSlots({ contentTypeId: '', masterData: masterData as never, setError })
    );

    const mockEvent = {
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
      dataTransfer: { files: [makeFile('photo.jpg'), makeFile('track.mp3')] as unknown as FileList }
    } as unknown as React.DragEvent;

    act(() => {
      result.current.handleVariantDropZoneDrop(mockEvent);
    });

    expect(setError).toHaveBeenCalled();
    expect(result.current.fileSlots).toHaveLength(1);
  });

  it('同種ファイル複数ドロップ → 新規バリアントスロット作成', () => {
    const setError = vi.fn();
    const masterData = { archiveTypeAssignments: [] };
    const { result } = renderHook(() =>
      useFileSlots({ contentTypeId: '', masterData: masterData as never, setError })
    );

    const mockEvent = {
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
      dataTransfer: { files: [makeFile('photo.jpg'), makeFile('art.png')] as unknown as FileList }
    } as unknown as React.DragEvent;

    act(() => {
      result.current.handleVariantDropZoneDrop(mockEvent);
    });

    expect(setError).not.toHaveBeenCalled();
    expect(result.current.fileSlots).toHaveLength(2);
    expect(result.current.fileSlots[1].type).toBe('variant');
  });
});

const cgMasterData = {
  contentTypes: [],
  archiveTypes: [],
  archiveTypeAssignments: [
    { contentTypeId: 'cg', archiveTypeId: 'cbz', isDefault: false },
    { contentTypeId: 'cg', archiveTypeId: 'zip', isDefault: false },
    { contentTypeId: 'cg', archiveTypeId: 'jpeg', isDefault: false },
    { contentTypeId: 'cg', archiveTypeId: 'png', isDefault: false }
  ],
  maturityRatings: [],
  creatorTypes: [],
  platforms: [],
  publishers: [],
  creators: [],
  creatorsWithId: []
};

describe('useFileSlots - mainSlotZipHasNonImages', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('zip ファイルなし → null', () => {
    const { result } = renderHook(() => useFileSlots(defaultParams));
    expect(result.current.mainSlotZipHasNonImages).toBeNull();
  });

  it('mainSlot に画像のみの cbz ドロップ → false', async () => {
    const { ZipReader } = await import('@zip.js/zip.js');
    vi.mocked(ZipReader).mockImplementation(function () {
      return {
        getEntries: vi.fn().mockResolvedValue([
          { filename: 'image01.jpg', directory: false },
          { filename: 'image02.png', directory: false }
        ]),
        close: vi.fn().mockResolvedValue(undefined)
      };
    } as never);

    const { result } = renderHook(() => useFileSlots(defaultParams));
    await act(async () => {
      await result.current.handleFileDrop('main', [makeFile('comic.cbz')]);
    });

    expect(result.current.mainSlotZipHasNonImages).toBe(false);
  });

  it('mainSlot に非画像含む cbz ドロップ（contentType 未選択）→ true', async () => {
    const { ZipReader } = await import('@zip.js/zip.js');
    vi.mocked(ZipReader).mockImplementation(function () {
      return {
        getEntries: vi.fn().mockResolvedValue([
          { filename: 'image01.jpg', directory: false },
          { filename: 'readme.txt', directory: false }
        ]),
        close: vi.fn().mockResolvedValue(undefined)
      };
    } as never);

    const { result } = renderHook(() => useFileSlots(defaultParams));
    await act(async () => {
      await result.current.handleFileDrop('main', [makeFile('archive.cbz')]);
    });

    expect(result.current.mainSlotZipHasNonImages).toBe(true);
    // エラーは出ない（contentType 未選択のため拒否しない）
    // ファイルは追加されている
    expect(result.current.fileSlots[0].files).toHaveLength(1);
  });

  it('mainSlot に非画像含む cbz ドロップ（contentType=manga）→ エラー・mainSlotZipHasNonImages は true', async () => {
    const { ZipReader } = await import('@zip.js/zip.js');
    vi.mocked(ZipReader).mockImplementation(function () {
      return {
        getEntries: vi.fn().mockResolvedValue([
          { filename: 'image01.jpg', directory: false },
          { filename: 'readme.txt', directory: false }
        ]),
        close: vi.fn().mockResolvedValue(undefined)
      };
    } as never);

    const setError = vi.fn();
    const masterData = {
      archiveTypeAssignments: [{ contentTypeId: 'manga', archiveTypeId: 'cbz' }]
    };
    const { result } = renderHook(() =>
      useFileSlots({ contentTypeId: 'manga', masterData: masterData as never, setError })
    );
    await act(async () => {
      await result.current.handleFileDrop('main', [makeFile('comic.cbz')]);
    });

    expect(setError).toHaveBeenCalledWith(NON_IMAGE_ZIP_GUIDE);
    expect(result.current.rejectedDrop?.slotId).toBe('main');
    expect(result.current.fileSlots[0].files).toHaveLength(0);
    // ファイルが追加されていないため null
    expect(result.current.mainSlotZipHasNonImages).toBeNull();
  });

  it('zip ファイルを removeFile で削除すると null に戻る', async () => {
    const { ZipReader } = await import('@zip.js/zip.js');
    vi.mocked(ZipReader).mockImplementation(function () {
      return {
        getEntries: vi.fn().mockResolvedValue([
          { filename: 'image01.jpg', directory: false },
          { filename: 'readme.txt', directory: false }
        ]),
        close: vi.fn().mockResolvedValue(undefined)
      };
    } as never);

    const { result } = renderHook(() => useFileSlots(defaultParams));
    await act(async () => {
      await result.current.handleFileDrop('main', [makeFile('archive.cbz')]);
    });
    expect(result.current.mainSlotZipHasNonImages).toBe(true);

    act(() => {
      result.current.removeFile('main', 0);
    });
    expect(result.current.mainSlotZipHasNonImages).toBeNull();
  });

  it('clearSlotFiles 後 → null に戻る', async () => {
    const { ZipReader } = await import('@zip.js/zip.js');
    vi.mocked(ZipReader).mockImplementation(function () {
      return {
        getEntries: vi.fn().mockResolvedValue([
          { filename: 'image01.jpg', directory: false },
          { filename: 'readme.txt', directory: false }
        ]),
        close: vi.fn().mockResolvedValue(undefined)
      };
    } as never);

    const { result } = renderHook(() => useFileSlots(defaultParams));
    await act(async () => {
      await result.current.handleFileDrop('main', [makeFile('archive.cbz')]);
    });
    expect(result.current.mainSlotZipHasNonImages).toBe(true);

    act(() => {
      result.current.clearSlotFiles('main');
    });
    expect(result.current.mainSlotZipHasNonImages).toBeNull();
  });
});

describe('useFileSlots - contentType 未選択時のアーカイブ複数ドロップ制限', () => {
  const archiveMasterData = {
    archiveTypeAssignments: [
      { contentTypeId: 'manga', archiveTypeId: 'cbz' },
      { contentTypeId: 'cg', archiveTypeId: 'cbz' },
      { contentTypeId: 'files', archiveTypeId: 'rar' }
    ]
  };

  it('CBZ 2枚を同時ドロップ（manga/cg 限定形式）→ エラー・追加なし', async () => {
    const setError = vi.fn();
    const { result } = renderHook(() =>
      useFileSlots({ contentTypeId: '', masterData: archiveMasterData as never, setError })
    );
    await act(async () => {
      await result.current.handleFileDrop('main', [makeFile('vol1.cbz'), makeFile('vol2.cbz')]);
    });
    expect(setError).toHaveBeenCalledWith(expect.stringContaining('1つだけ'));
    expect(result.current.fileSlots[0].files).toHaveLength(0);
  });

  it('RAR 2枚を同時ドロップ（files 限定形式）→ エラーなし・追加OK', async () => {
    const setError = vi.fn();
    const { result } = renderHook(() =>
      useFileSlots({ contentTypeId: '', masterData: archiveMasterData as never, setError })
    );
    await act(async () => {
      await result.current.handleFileDrop('main', [
        makeFile('archive1.rar'),
        makeFile('archive2.rar')
      ]);
    });
    expect(setError).not.toHaveBeenCalledWith(expect.any(String));
    expect(result.current.fileSlots[0].files).toHaveLength(2);
  });

  it('スロットに CBZ が 1 枚ある状態でさらに CBZ を 1 枚ドロップ → エラー', async () => {
    const setError = vi.fn();
    const { result } = renderHook(() =>
      useFileSlots({ contentTypeId: '', masterData: archiveMasterData as never, setError })
    );
    await act(async () => {
      await result.current.handleFileDrop('main', [makeFile('vol1.cbz')]);
    });
    expect(result.current.fileSlots[0].files).toHaveLength(1);
    setError.mockClear();

    await act(async () => {
      await result.current.handleFileDrop('main', [makeFile('vol2.cbz')]);
    });
    expect(setError).toHaveBeenCalledWith(expect.stringContaining('1つだけ'));
    expect(result.current.fileSlots[0].files).toHaveLength(1);
  });
});

describe('useFileSlots - variant スロットの archiveType バリデーション', () => {
  it('main が cg の時、contentTypeId 未選択の variant スロットに動画ファイルをドロップできる', () => {
    const setError = vi.fn<(error: string | null) => void>();
    const { result } = renderHook(() =>
      useFileSlots({ contentTypeId: 'cg', masterData: cgMasterData, setError })
    );

    act(() => {
      result.current.addVariantSlot();
    });
    const variantId = result.current.fileSlots[1].id;

    act(() => {
      result.current.handleFileDrop(variantId, [makeFile('video.mp4')]);
    });

    expect(setError).not.toHaveBeenCalledWith(expect.any(String));
    expect(result.current.fileSlots[1].files).toHaveLength(1);
  });

  it('main が cg の時、contentTypeId 選択済み (video) の variant スロットに動画ファイルをドロップできる', () => {
    const setError = vi.fn<(error: string | null) => void>();
    const { result } = renderHook(() =>
      useFileSlots({ contentTypeId: 'cg', masterData: cgMasterData, setError })
    );

    act(() => {
      result.current.addVariantSlot();
    });
    const variantId = result.current.fileSlots[1].id;
    act(() => {
      result.current.updateSlot(variantId, { contentTypeId: 'video' });
    });

    act(() => {
      result.current.handleFileDrop(variantId, [makeFile('video.mp4')]);
    });

    expect(setError).not.toHaveBeenCalledWith(expect.any(String));
    expect(result.current.fileSlots[1].files).toHaveLength(1);
  });

  it('main が cg の時、main スロットへの動画ファイルは拒否される', () => {
    const setError = vi.fn<(error: string | null) => void>();
    const { result } = renderHook(() =>
      useFileSlots({ contentTypeId: 'cg', masterData: cgMasterData, setError })
    );

    act(() => {
      result.current.handleFileDrop('main', [makeFile('video.mp4')]);
    });

    expect(setError).toHaveBeenCalled();
    expect(result.current.fileSlots[0].files).toHaveLength(0);
  });
});
