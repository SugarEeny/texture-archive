import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import AddPurchaseContentPage from './AddPurchaseContentPage';
import type { Api } from '../services/api';

// AddContentShell が張る EntitySuggestionsProvider が実ネットワークへ出ないようにする
vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal<{ api: Api }>();
  return {
    ...actual,
    api: {
      ...actual.api,
      getPeopleSuggestions: vi.fn(async () => ({ creators: [], publishers: [] })),
      getSeriesSuggestions: vi.fn(async () => [])
    }
  };
});

// useContentTypeAutoSelect の setContentTypeId をキャプチャして直接呼び出す
let capturedSetContentTypeId: (id: string) => void = () => {};
let mockCompatibleContentTypes: Array<{ id: string; name: string }> = [];
vi.mock('../hooks/useContentTypeAutoSelect', () => ({
  useContentTypeAutoSelect: ({ setContentTypeId }: { setContentTypeId: (id: string) => void }) => {
    capturedSetContentTypeId = setContentTypeId;
    return { compatibleContentTypes: mockCompatibleContentTypes };
  }
}));

const mockSetError = vi.fn();
const mockSetContentTypeId = vi.fn();
let mockFileSlots: Array<{ id: string; type: string; files: Array<{ name: string }> }> = [];
let mockMainSlotZipHasNonImages: boolean | null = null;

vi.mock('../hooks/useAddPurchaseForm', () => ({
  useAddPurchaseForm: () => ({
    masterData: {
      contentTypes: [{ id: 'files', name: 'その他ファイル' }],
      maturityRatings: [],
      platforms: [],
      creatorTypes: [],
      tagCategories: [],
      archiveTypeAssignments: []
    },
    contentTypeId: '',
    setContentTypeId: mockSetContentTypeId,
    setError: mockSetError,
    title: '',
    setTitle: vi.fn(),
    maturityRatingId: '',
    platformId: '',
    releaseDate: '',
    description: '',
    score: null,
    publisherName: '',
    purchaseAuthorName: '',
    purchaseOwnerKind: 'publisher',
    purchaseOwner: {
      kind: 'publisher',
      publisher: { name: '', id: null },
      author: { name: '', id: null }
    },
    seriesName: '',
    tags: [],
    creators: [],
    allTags: [],
    tagCategories: [],
    error: null,
    isSubmitting: false,
    formErrors: {},
    variantErrors: new Set(),
    newTagDialog: null,
    modifiedFields: new Set(),
    creatorsModified: false,
    tagsModified: false,
    setFormErrors: vi.fn(),
    clearVariantError: vi.fn(),
    handleNewTagConfirm: vi.fn(),
    closeNewTagDialog: vi.fn(),
    resetField: vi.fn(),
    resetCreatorsToInitial: vi.fn(),
    resetTagsToInitial: vi.fn()
  })
}));

vi.mock('../hooks/useFileSlots', () => ({
  useFileSlots: () => ({
    fileSlots: mockFileSlots,
    mainSlotZipHasNonImages: mockMainSlotZipHasNonImages,
    selectedSlotId: 'main',
    setSelectedSlotId: vi.fn(),
    dragOverSlotId: null,
    variantDropZoneDragOver: false,
    setVariantDropZoneDragOver: vi.fn(),
    previewUrls: new Map(),
    zipContents: new Map(),
    expandedZips: new Set(),
    setExpandedZips: vi.fn(),
    slotListHeights: {},
    addVariantSlot: vi.fn(),
    removeSlot: vi.fn(),
    updateSlot: vi.fn(),
    removeFile: vi.fn(),
    clearSlotFiles: vi.fn(),
    handleFileDrop: vi.fn(),
    handleDragOver: vi.fn(),
    handleDragLeave: vi.fn(),
    handleDrop: vi.fn(),
    handleVariantDropZoneDrop: vi.fn(),
    startResize: vi.fn(),
    resetSlots: vi.fn()
  })
}));

vi.mock('../hooks/useAddPurchasePage', () => ({
  useAddPurchasePage: () => ({
    selectedSlot: { id: 'main', type: 'main', files: [], label: '', contentTypeId: '' },
    isConfirmOpen: false,
    setIsConfirmOpen: vi.fn(),
    successMessage: null,
    setSuccessMessage: vi.fn(),
    handleOpenConfirm: vi.fn(),
    handleConfirmed: vi.fn(),
    priceInputs: [],
    setPriceInputs: vi.fn(),
    handleClearFiles: vi.fn()
  })
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  // Shell が採録の `?collected=` を読む。無し = 従来どおり
  useSearchParams: () => [new URLSearchParams(), vi.fn()]
}));

// 重い子コンポーネントはスタブ化
let capturedCompatibleTypes: Array<{ id: string; name: string }> = [];
vi.mock('../components/add-purchase/MainContentForm', () => ({
  MainContentForm: ({
    compatibleContentTypes
  }: {
    compatibleContentTypes: Array<{ id: string; name: string }>;
  }) => {
    capturedCompatibleTypes = compatibleContentTypes ?? [];
    return <div data-testid='main-content-form' />;
  }
}));
vi.mock('../components/add-purchase/VariantForm', () => ({
  VariantForm: () => <div data-testid='variant-form' />
}));
vi.mock('../components/add-purchase/NewTagDialog', () => ({
  NewTagDialog: () => null
}));
vi.mock('../components/common/ContentCardPreview', () => ({
  ContentCardPreview: () => <div />
}));
vi.mock('../components/add-purchase/FileSlotTabs', () => ({
  FileSlotTabs: () => <div />
}));
vi.mock('../components/common/FormFooter', () => ({
  FormFooter: () => <div />
}));
vi.mock('../components/UnifiedModal', () => ({
  UnifiedModal: ({ children }: { children: React.ReactNode }) => <div>{children}</div>
}));

vi.mock('../hooks/useUnsavedChangesGuard', () => ({
  useUnsavedChangesGuard: () => ({
    isBlocked: false,
    destinationKind: 'other',
    proceed: vi.fn(),
    cancel: vi.fn(),
    proceedWithCarryover: vi.fn()
  })
}));

vi.mock('../contexts/AddFormCarryoverContext', () => ({
  useAddFormCarryover: () => ({
    setPending: vi.fn(),
    consume: vi.fn(() => null),
    peekArticleDrafts: () => null,
    clearArticleDrafts: vi.fn()
  }),
  AddFormCarryoverProvider: ({ children }: { children: React.ReactNode }) => children
}));

vi.mock('../hooks/useAddFormCarryoverRestore', () => ({
  useAddFormCarryoverRestore: () => {}
}));

vi.mock('../components/common/UnsavedChangesModal', () => ({
  UnsavedChangesModal: () => null
}));
vi.mock('../components/BottomSheet', () => ({
  BottomSheet: ({ children }: { children: React.ReactNode }) => <div>{children}</div>
}));
vi.mock('../components/common/ErrorBanner', () => ({
  ErrorBanner: () => null
}));
vi.mock('../components/common/SuccessBanner', () => ({
  SuccessBanner: () => null
}));
vi.mock('@/components/ui/button', () => ({
  Button: ({ children, onClick }: { children: React.ReactNode; onClick?: () => void }) => (
    <button onClick={onClick}>{children}</button>
  )
}));

describe('AddPurchaseContentPage - ContentType 選択バリデーション', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFileSlots = [{ id: 'main', type: 'main', files: [] }];
  });

  it('複数アーカイブ保持中に manga を選択 → setError が呼ばれる', () => {
    // 2件のアーカイブを持つスロット
    mockFileSlots = [
      {
        id: 'main',
        type: 'main',
        files: [{ name: 'vol1.cbz' }, { name: 'vol2.zip' }]
      }
    ];
    render(<AddPurchaseContentPage />);

    capturedSetContentTypeId('manga');

    expect(mockSetError).toHaveBeenCalledWith(expect.stringContaining('アーカイブは1つまで'));
  });

  it('アーカイブ1件の状態で manga を選択 → エラーなし・setContentTypeId が呼ばれる', () => {
    mockFileSlots = [
      {
        id: 'main',
        type: 'main',
        files: [{ name: 'comic.cbz' }]
      }
    ];
    render(<AddPurchaseContentPage />);

    capturedSetContentTypeId('manga');

    expect(mockSetError).not.toHaveBeenCalledWith(expect.any(String));
    expect(mockSetContentTypeId).toHaveBeenCalledWith('manga');
  });
});

describe('AddPurchaseContentPage - 書庫が複数ある時の作品形式の切り替え', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFileSlots = [{ id: 'main', type: 'main', files: [{ name: 'a.zip' }, { name: 'b.zip' }] }];
  });

  it('novel（files 以外）へ切り替えると警告する', () => {
    render(<AddPurchaseContentPage />);
    capturedSetContentTypeId('novel');
    expect(mockSetError).toHaveBeenCalledWith(expect.stringContaining('アーカイブは1つまで'));
  });

  it('files へ切り替える時は警告しない', () => {
    render(<AddPurchaseContentPage />);
    capturedSetContentTypeId('files');
    expect(mockSetError).not.toHaveBeenCalled();
    expect(mockSetContentTypeId).toHaveBeenCalledWith('files');
  });

  it('スロットごとに 1 つずつなら警告しない（差分スロットの書庫を数え合わせない）', () => {
    mockFileSlots = [
      { id: 'main', type: 'main', files: [{ name: 'a.zip' }] },
      { id: 'v1', type: 'variant', files: [{ name: 'b.zip' }] }
    ];
    render(<AddPurchaseContentPage />);
    capturedSetContentTypeId('novel');
    expect(mockSetError).not.toHaveBeenCalled();
  });
});

describe('AddPurchaseContentPage - files 動的フィルタリング', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFileSlots = [{ id: 'main', type: 'main', files: [] }];
    capturedCompatibleTypes = [];
    mockMainSlotZipHasNonImages = null;
    mockCompatibleContentTypes = [];
  });

  it('不明拡張子（files のみ互換） → files がそのまま渡される', () => {
    mockCompatibleContentTypes = [{ id: 'files', name: 'その他ファイル' }];
    render(<AddPurchaseContentPage />);
    expect(capturedCompatibleTypes.some((c) => c.id === 'files')).toBe(true);
  });

  it('jpg など（manga/cg/image + files が互換） → files も選択肢に残る', () => {
    mockCompatibleContentTypes = [
      { id: 'manga', name: '漫画' },
      { id: 'cg', name: 'CG集' },
      { id: 'image', name: '画像' },
      { id: 'files', name: 'その他ファイル' }
    ];
    mockMainSlotZipHasNonImages = null;
    render(<AddPurchaseContentPage />);
    expect(capturedCompatibleTypes.some((c) => c.id === 'files')).toBe(true);
    expect(capturedCompatibleTypes.some((c) => c.id === 'manga')).toBe(true);
  });

  it('非画像含む zip（mainSlotZipHasNonImages===true）→ files が保持される', () => {
    mockCompatibleContentTypes = [
      { id: 'manga', name: '漫画' },
      { id: 'files', name: 'その他ファイル' }
    ];
    mockMainSlotZipHasNonImages = true;
    render(<AddPurchaseContentPage />);
    expect(capturedCompatibleTypes.some((c) => c.id === 'files')).toBe(true);
    expect(capturedCompatibleTypes.some((c) => c.id === 'manga')).toBe(true);
  });

  it('画像のみ zip（mainSlotZipHasNonImages===false）→ files も選択肢に残る', () => {
    mockCompatibleContentTypes = [
      { id: 'manga', name: '漫画' },
      { id: 'files', name: 'その他ファイル' }
    ];
    mockMainSlotZipHasNonImages = false;
    render(<AddPurchaseContentPage />);
    expect(capturedCompatibleTypes.some((c) => c.id === 'files')).toBe(true);
    expect(capturedCompatibleTypes.some((c) => c.id === 'manga')).toBe(true);
  });
});
