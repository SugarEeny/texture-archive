import { renderHook } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { useContentTypeAutoSelect } from './useContentTypeAutoSelect';
import type { MasterData } from '../services/api';
import type { FileSlot } from '../utils/fileUtils';
import { createMockCollectedSlotFiles } from '../test-utils/mockFileSlot';

// テスト用マスターデータ
// zip → manga(非デフォルト), cg(デフォルト)
// cbz → manga(デフォルト)
// mp3 → audio(デフォルト)
const BASE_MASTER: MasterData = {
  contentTypes: [
    { id: 'manga', name: '漫画' },
    { id: 'cg', name: 'CG集' },
    { id: 'audio', name: '音声' }
  ],
  archiveTypes: [],
  archiveTypeAssignments: [
    { contentTypeId: 'manga', archiveTypeId: 'zip', isDefault: false },
    { contentTypeId: 'manga', archiveTypeId: 'cbz', isDefault: true },
    { contentTypeId: 'cg', archiveTypeId: 'zip', isDefault: true },
    { contentTypeId: 'audio', archiveTypeId: 'mp3', isDefault: true }
  ],
  maturityRatings: [],
  creatorTypes: [],
  platforms: [],
  creatorsWithId: []
};

// 画像形式自動選択テスト用マスターデータ
// png/webp/jpeg → manga(非デフォルト), cg(非デフォルト), image(デフォルト)
const IMAGE_MASTER: MasterData = {
  contentTypes: [
    { id: 'manga', name: '漫画' },
    { id: 'cg', name: 'CG集' },
    { id: 'image', name: '画像' }
  ],
  archiveTypes: [],
  archiveTypeAssignments: [
    { contentTypeId: 'manga', archiveTypeId: 'png', isDefault: false },
    { contentTypeId: 'cg', archiveTypeId: 'png', isDefault: false },
    { contentTypeId: 'image', archiveTypeId: 'png', isDefault: true },
    { contentTypeId: 'manga', archiveTypeId: 'webp', isDefault: false },
    { contentTypeId: 'cg', archiveTypeId: 'webp', isDefault: false },
    { contentTypeId: 'image', archiveTypeId: 'webp', isDefault: true },
    { contentTypeId: 'manga', archiveTypeId: 'jpeg', isDefault: false },
    { contentTypeId: 'cg', archiveTypeId: 'jpeg', isDefault: false },
    { contentTypeId: 'image', archiveTypeId: 'jpeg', isDefault: true }
  ],
  maturityRatings: [],
  creatorTypes: [],
  platforms: [],
  creatorsWithId: []
};

// restrictToGroup テスト用マスターデータ（全グループを含む）
const GROUP_MASTER: MasterData = {
  contentTypes: [
    { id: 'manga', name: '漫画' },
    { id: 'cg', name: 'CG集' },
    { id: 'image', name: '画像' },
    { id: 'voice', name: '音声作品' },
    { id: 'audio', name: 'オーディオ' },
    { id: 'video', name: '動画' }
  ],
  archiveTypes: [],
  archiveTypeAssignments: [],
  maturityRatings: [],
  creatorTypes: [],
  platforms: [],
  creatorsWithId: []
};

// 作品ファイル（束）の kind による絞り込みテスト用マスターデータ。
// txt は novel/manga どちらにも割り当てておき、拡張子だけでは絞り込めないケースを作る
// （kind='text' の作品ファイルなら novel だけに絞られることを確認するため）
const COLLECTED_TEXT_MASTER: MasterData = {
  contentTypes: [
    { id: 'novel', name: '小説' },
    { id: 'manga', name: '漫画' }
  ],
  archiveTypes: [],
  archiveTypeAssignments: [
    { contentTypeId: 'novel', archiveTypeId: 'txt', isDefault: true },
    { contentTypeId: 'manga', archiveTypeId: 'txt', isDefault: false }
  ],
  maturityRatings: [],
  creatorTypes: [],
  platforms: [],
  creatorsWithId: []
};

function makeFile(name: string): File {
  return new File([], name);
}

function makeMainSlot(files: File[]): FileSlot {
  return { id: 'main', type: 'main', files, label: 'main', contentTypeId: '' };
}

function makeVariantSlot(): FileSlot {
  return { id: 'v1', type: 'variant', files: [], label: '', contentTypeId: '' };
}

/** 手元ファイルは無いが採録の作品ファイル（束）だけを持つ main スロット */
function makeCollectedMainSlot(overrides: Parameters<typeof createMockCollectedSlotFiles>[0] = {}) {
  return {
    id: 'main',
    type: 'main' as const,
    files: [],
    label: 'main',
    contentTypeId: '',
    collectedFiles: createMockCollectedSlotFiles(overrides)
  };
}

// ------------------------------------------------------------------
// compatibleContentTypes の計算ロジック
// ------------------------------------------------------------------
describe('useContentTypeAutoSelect - compatibleContentTypes', () => {
  it('masterData が null のとき、空配列を返す', () => {
    const { result } = renderHook(() =>
      useContentTypeAutoSelect({
        masterData: null,
        fileSlots: [makeMainSlot([])],
        contentTypeId: '',
        setContentTypeId: vi.fn()
      })
    );
    expect(result.current.compatibleContentTypes).toEqual([]);
  });

  it('main スロットにファイルがないとき、全 contentTypes を返す', () => {
    const { result } = renderHook(() =>
      useContentTypeAutoSelect({
        masterData: BASE_MASTER,
        fileSlots: [makeMainSlot([])],
        contentTypeId: '',
        setContentTypeId: vi.fn()
      })
    );
    expect(result.current.compatibleContentTypes).toEqual(BASE_MASTER.contentTypes);
  });

  it('main スロットがないとき（variant のみ）、全 contentTypes を返す', () => {
    const { result } = renderHook(() =>
      useContentTypeAutoSelect({
        masterData: BASE_MASTER,
        fileSlots: [makeVariantSlot()],
        contentTypeId: '',
        setContentTypeId: vi.fn()
      })
    );
    expect(result.current.compatibleContentTypes).toEqual(BASE_MASTER.contentTypes);
  });

  it('.zip ファイルのとき、zip に対応する manga と cg を返す', () => {
    const { result } = renderHook(() =>
      useContentTypeAutoSelect({
        masterData: BASE_MASTER,
        fileSlots: [makeMainSlot([makeFile('archive.zip')])],
        contentTypeId: '',
        setContentTypeId: vi.fn()
      })
    );
    const ids = result.current.compatibleContentTypes.map((ct) => ct.id);
    expect(ids).toContain('manga');
    expect(ids).toContain('cg');
    expect(ids).not.toContain('audio');
  });

  it('.cbz ファイルのとき、manga のみ返す', () => {
    const { result } = renderHook(() =>
      useContentTypeAutoSelect({
        masterData: BASE_MASTER,
        fileSlots: [makeMainSlot([makeFile('comic.cbz')])],
        contentTypeId: '',
        setContentTypeId: vi.fn()
      })
    );
    expect(result.current.compatibleContentTypes.map((ct) => ct.id)).toEqual(['manga']);
  });

  it('.mp3 ファイルのとき、audio のみ返す', () => {
    const { result } = renderHook(() =>
      useContentTypeAutoSelect({
        masterData: BASE_MASTER,
        fileSlots: [makeMainSlot([makeFile('track.mp3')])],
        contentTypeId: '',
        setContentTypeId: vi.fn()
      })
    );
    expect(result.current.compatibleContentTypes.map((ct) => ct.id)).toEqual(['audio']);
  });

  it('拡張子をまたいで互換なし (zip + mp3) のとき、空配列を返す', () => {
    const { result } = renderHook(() =>
      useContentTypeAutoSelect({
        masterData: BASE_MASTER,
        fileSlots: [makeMainSlot([makeFile('archive.zip'), makeFile('track.mp3')])],
        contentTypeId: '',
        setContentTypeId: vi.fn()
      })
    );
    expect(result.current.compatibleContentTypes).toEqual([]);
  });

  it('as-is の archiveType は任意の拡張子にマッチする', () => {
    const masterWithAsIs: MasterData = {
      ...BASE_MASTER,
      archiveTypeAssignments: [
        ...BASE_MASTER.archiveTypeAssignments,
        { contentTypeId: 'cg', archiveTypeId: 'as-is', isDefault: false }
      ]
    };
    const { result } = renderHook(() =>
      useContentTypeAutoSelect({
        masterData: masterWithAsIs,
        fileSlots: [makeMainSlot([makeFile('image.png')])],
        contentTypeId: '',
        setContentTypeId: vi.fn()
      })
    );
    expect(result.current.compatibleContentTypes.map((ct) => ct.id)).toContain('cg');
  });
});

// ------------------------------------------------------------------
// 自動選択 useEffect
// ------------------------------------------------------------------
describe('useContentTypeAutoSelect - 自動選択', () => {
  it('ファイルがないとき、setContentTypeId は呼ばれない', () => {
    const setContentTypeId = vi.fn();
    renderHook(() =>
      useContentTypeAutoSelect({
        masterData: BASE_MASTER,
        fileSlots: [makeMainSlot([])],
        contentTypeId: '',
        setContentTypeId
      })
    );
    expect(setContentTypeId).not.toHaveBeenCalled();
  });

  it('互換が 1 件のとき、その contentTypeId が自動選択される (.cbz → manga)', () => {
    const setContentTypeId = vi.fn();
    renderHook(() =>
      useContentTypeAutoSelect({
        masterData: BASE_MASTER,
        fileSlots: [makeMainSlot([makeFile('comic.cbz')])],
        contentTypeId: '',
        setContentTypeId
      })
    );
    expect(setContentTypeId).toHaveBeenCalledWith('manga');
  });

  it('デフォルト assignment があるとき、その contentTypeId が自動選択される (.zip → cg)', () => {
    const setContentTypeId = vi.fn();
    renderHook(() =>
      useContentTypeAutoSelect({
        masterData: BASE_MASTER,
        fileSlots: [makeMainSlot([makeFile('archive.zip')])],
        contentTypeId: '',
        setContentTypeId
      })
    );
    // zip: manga(isDefault=false), cg(isDefault=true) → cg が選ばれる
    expect(setContentTypeId).toHaveBeenCalledWith('cg');
  });

  it('既存選択が互換リストにあるとき、setContentTypeId は呼ばれない', () => {
    const setContentTypeId = vi.fn();
    renderHook(() =>
      useContentTypeAutoSelect({
        masterData: BASE_MASTER,
        fileSlots: [makeMainSlot([makeFile('archive.zip')])],
        contentTypeId: 'manga', // zip に対応している
        setContentTypeId
      })
    );
    expect(setContentTypeId).not.toHaveBeenCalled();
  });

  it('既存選択が非互換になったとき、空文字列にクリアされる', () => {
    const setContentTypeId = vi.fn();
    renderHook(() =>
      useContentTypeAutoSelect({
        masterData: BASE_MASTER,
        fileSlots: [makeMainSlot([makeFile('comic.cbz')])],
        contentTypeId: 'audio', // cbz には対応していない
        setContentTypeId
      })
    );
    expect(setContentTypeId).toHaveBeenCalledWith('');
  });

  it('.png ファイルのとき、image が自動選択される', () => {
    const setContentTypeId = vi.fn();
    renderHook(() =>
      useContentTypeAutoSelect({
        masterData: IMAGE_MASTER,
        fileSlots: [makeMainSlot([makeFile('photo.png')])],
        contentTypeId: '',
        setContentTypeId
      })
    );
    expect(setContentTypeId).toHaveBeenCalledWith('image');
  });

  it('.webp ファイルのとき、image が自動選択される', () => {
    const setContentTypeId = vi.fn();
    renderHook(() =>
      useContentTypeAutoSelect({
        masterData: IMAGE_MASTER,
        fileSlots: [makeMainSlot([makeFile('photo.webp')])],
        contentTypeId: '',
        setContentTypeId
      })
    );
    expect(setContentTypeId).toHaveBeenCalledWith('image');
  });

  it('.jpeg ファイルのとき、image が自動選択される', () => {
    const setContentTypeId = vi.fn();
    renderHook(() =>
      useContentTypeAutoSelect({
        masterData: IMAGE_MASTER,
        fileSlots: [makeMainSlot([makeFile('photo.jpeg')])],
        contentTypeId: '',
        setContentTypeId
      })
    );
    expect(setContentTypeId).toHaveBeenCalledWith('image');
  });
});

// ------------------------------------------------------------------
// 作品ファイル（束）だけを持つ main スロット（手元ファイルなし）
// ------------------------------------------------------------------
describe('useContentTypeAutoSelect - collectedFiles のみの main スロット', () => {
  it('拡張子は collectedFiles.exts から候補を算出する（手元ファイルが無くても機能する）', () => {
    // BASE_MASTER の cbz は manga のみ（isDefault）に割り当て。files が空でも
    // 全 contentTypes（manga/cg/audio）を返してしまっては exts が効いていない
    const { result } = renderHook(() =>
      useContentTypeAutoSelect({
        masterData: BASE_MASTER,
        fileSlots: [makeCollectedMainSlot({ kind: 'images', exts: ['cbz'] })],
        contentTypeId: '',
        setContentTypeId: vi.fn()
      })
    );
    expect(result.current.compatibleContentTypes.map((ct) => ct.id)).toEqual(['manga']);
  });

  it('kind に対応しない作品形式は拡張子が一致していても候補から外す', () => {
    const { result } = renderHook(() =>
      useContentTypeAutoSelect({
        masterData: COLLECTED_TEXT_MASTER,
        fileSlots: [makeCollectedMainSlot({ kind: 'text', exts: ['txt'] })],
        contentTypeId: '',
        setContentTypeId: vi.fn()
      })
    );
    // txt は novel/manga 両方に割り当てられているが、kind='text' は novel にしか置けない
    expect(result.current.compatibleContentTypes.map((ct) => ct.id)).toEqual(['novel']);
  });

  it("kind='text' の自動選択で novel が選ばれる（manga には絞り込まれない）", () => {
    const setContentTypeId = vi.fn();
    renderHook(() =>
      useContentTypeAutoSelect({
        masterData: COLLECTED_TEXT_MASTER,
        fileSlots: [makeCollectedMainSlot({ kind: 'text', exts: ['txt'] })],
        contentTypeId: '',
        setContentTypeId
      })
    );
    expect(setContentTypeId).toHaveBeenCalledWith('novel');
  });
});

describe('useContentTypeAutoSelect - 作品形式 article に本体ファイルを置く', () => {
  it('article は格納形式の割当が無いので候補外になり、選択済みの article は空に戻される', () => {
    const master: MasterData = {
      ...BASE_MASTER,
      contentTypes: [...BASE_MASTER.contentTypes, { id: 'article', name: '記事' }]
    };
    const setContentTypeId = vi.fn();
    const { result } = renderHook(() =>
      useContentTypeAutoSelect({
        masterData: master,
        fileSlots: [makeMainSlot([makeFile('a.cbz')])],
        contentTypeId: 'article',
        setContentTypeId
      })
    );
    expect(result.current.compatibleContentTypes.map((ct) => ct.id)).not.toContain('article');
    expect(setContentTypeId).toHaveBeenCalledWith('');
  });
});

// ------------------------------------------------------------------
// restrictToGroup モード（編集ページ用）
// ------------------------------------------------------------------
describe('useContentTypeAutoSelect - restrictToGroup', () => {
  it('restrictToGroup=true・contentTypeId="manga" → image グループ (manga/cg/image) のみ返す', () => {
    const { result } = renderHook(() =>
      useContentTypeAutoSelect({
        masterData: GROUP_MASTER,
        fileSlots: [],
        contentTypeId: 'manga',
        setContentTypeId: vi.fn(),
        restrictToGroup: true
      })
    );
    const ids = result.current.compatibleContentTypes.map((ct) => ct.id);
    expect(ids).toEqual(['manga', 'cg', 'image']);
  });

  it('restrictToGroup=true・contentTypeId="voice" → audio グループ (voice/audio) のみ返す', () => {
    const { result } = renderHook(() =>
      useContentTypeAutoSelect({
        masterData: GROUP_MASTER,
        fileSlots: [],
        contentTypeId: 'voice',
        setContentTypeId: vi.fn(),
        restrictToGroup: true
      })
    );
    const ids = result.current.compatibleContentTypes.map((ct) => ct.id);
    expect(ids).toEqual(['voice', 'audio']);
  });

  it('restrictToGroup=true・contentTypeId="video" → [video] のみ返す', () => {
    const { result } = renderHook(() =>
      useContentTypeAutoSelect({
        masterData: GROUP_MASTER,
        fileSlots: [],
        contentTypeId: 'video',
        setContentTypeId: vi.fn(),
        restrictToGroup: true
      })
    );
    const ids = result.current.compatibleContentTypes.map((ct) => ct.id);
    expect(ids).toEqual(['video']);
  });

  it('restrictToGroup=true・contentTypeId="" → 全件返却（グループ制限スキップ）', () => {
    const { result } = renderHook(() =>
      useContentTypeAutoSelect({
        masterData: GROUP_MASTER,
        fileSlots: [],
        contentTypeId: '',
        setContentTypeId: vi.fn(),
        restrictToGroup: true
      })
    );
    expect(result.current.compatibleContentTypes).toEqual(GROUP_MASTER.contentTypes);
  });

  it('restrictToGroup 未指定 → 全件返却（既存動作と変わらない）', () => {
    const { result } = renderHook(() =>
      useContentTypeAutoSelect({
        masterData: GROUP_MASTER,
        fileSlots: [],
        contentTypeId: 'manga',
        setContentTypeId: vi.fn()
      })
    );
    expect(result.current.compatibleContentTypes).toEqual(GROUP_MASTER.contentTypes);
  });

  // uploaded=true では cbz(container) ↔ 個別画像(loose) の切り替えが壊れるため image を切り離す
  it('uploaded=true・contentTypeId="manga" → image を除いた manga/cg のみ返す', () => {
    const { result } = renderHook(() =>
      useContentTypeAutoSelect({
        masterData: GROUP_MASTER,
        fileSlots: [],
        contentTypeId: 'manga',
        setContentTypeId: vi.fn(),
        restrictToGroup: true,
        uploaded: true
      })
    );
    const ids = result.current.compatibleContentTypes.map((ct) => ct.id);
    expect(ids).toEqual(['manga', 'cg']);
  });

  it('uploaded=true・contentTypeId="image" → [image] のみ返す', () => {
    const { result } = renderHook(() =>
      useContentTypeAutoSelect({
        masterData: GROUP_MASTER,
        fileSlots: [],
        contentTypeId: 'image',
        setContentTypeId: vi.fn(),
        restrictToGroup: true,
        uploaded: true
      })
    );
    const ids = result.current.compatibleContentTypes.map((ct) => ct.id);
    expect(ids).toEqual(['image']);
  });

  it('uploaded=true でも contentTypeId="voice" → voice/audio を返す', () => {
    const { result } = renderHook(() =>
      useContentTypeAutoSelect({
        masterData: GROUP_MASTER,
        fileSlots: [],
        contentTypeId: 'voice',
        setContentTypeId: vi.fn(),
        restrictToGroup: true,
        uploaded: true
      })
    );
    const ids = result.current.compatibleContentTypes.map((ct) => ct.id);
    expect(ids).toEqual(['voice', 'audio']);
  });
});

describe('useContentTypeAutoSelect - preferFiles（画像以外入りの zip）', () => {
  const FILES_MASTER: MasterData = {
    ...BASE_MASTER,
    contentTypes: [...BASE_MASTER.contentTypes, { id: 'files', name: 'その他ファイル' }],
    archiveTypeAssignments: [
      ...BASE_MASTER.archiveTypeAssignments,
      { contentTypeId: 'files', archiveTypeId: 'as-is', isDefault: false }
    ]
  };
  const run = (preferFiles: boolean, contentTypeId = '') => {
    const setContentTypeId = vi.fn();
    renderHook(() =>
      useContentTypeAutoSelect({
        masterData: FILES_MASTER,
        fileSlots: [makeMainSlot([makeFile('archive.zip')])],
        contentTypeId,
        setContentTypeId,
        preferFiles
      })
    );
    return setContentTypeId;
  };

  it('未選択なら default 行（cg）より files を優先して選ぶ', () => {
    expect(run(true)).toHaveBeenCalledWith('files');
  });

  it('preferFiles が false なら従来どおり default 行（cg）', () => {
    expect(run(false)).toHaveBeenCalledWith('cg');
  });

  it('既に選択済みなら上書きしない', () => {
    expect(run(true, 'manga')).not.toHaveBeenCalled();
  });
});
