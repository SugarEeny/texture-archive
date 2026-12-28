import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { AddContentShell } from './AddContentShell';
import type { FileSlot } from '../../utils/fileUtils';
import { useEntitySuggestions } from '../../contexts/useEntitySuggestions';
import type { Api, EntitySuggestions } from '../../services/api';
import type { ArticleDraft } from '../../utils/articleDrafts/articleDraftSummary';
import type { ArticleDraftsState } from '../../utils/articleDrafts/articleDraftsReducer';
import { EMPTY_ARTICLE_FORM } from '../../utils/articleForm';
import { scrollToFirstError } from './scrollToFirstError';
import { makeCollectedResolved } from '../../test-utils/makeCollectedResolved';

const peopleSuggestions: EntitySuggestions = {
  creators: [
    {
      id: 1,
      name: '候補作者A',
      distinguishingText: null,
      iconPath: null,
      imageUrl: null,
      totalCount: 1,
      countsByContentType: {},
      aliases: []
    }
  ],
  publishers: []
};

const mockGetCollectedResolved = vi.fn();
vi.mock('../../services/api', async (importOriginal) => {
  const actual = await importOriginal<{ api: Api }>();
  return {
    ...actual,
    api: {
      ...actual.api,
      getPeopleSuggestions: vi.fn(async () => peopleSuggestions),
      getSeriesSuggestions: vi.fn(async () => []),
      getCollectedResolved: (...args: unknown[]) => mockGetCollectedResolved(...args),
      getCollectedList: vi.fn(async () => ({ items: [], total: 0, page: 1, pageSize: 100 }))
    }
  };
});

/** `?collected=` の有無。採録由来の配線はここから始まる */
let mockSearchParams = new URLSearchParams();

/** Shell が EntitySuggestionsProvider を張っているかを mainFormSlot 側から観測する */
function EntitySuggestionsProbe() {
  const { creators, isLoaded } = useEntitySuggestions();
  return <div>{isLoaded ? creators.map((c) => c.name).join(',') : 'suggestions-loading'}</div>;
}

// ContentPreviewAndFiles に渡される previewProps をキャプチャ
let capturedPreviewProps: Record<string, unknown> = {};

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  useSearchParams: () => [mockSearchParams, vi.fn()],
  // 採録ダイアログの下部が作品へのリンクを持つ
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
    <a href={String(to)}>{children}</a>
  )
}));

let mockNarrow = false;
vi.mock('../../hooks/useResponsiveLayout', () => ({
  useResponsiveLayout: () => {
    const [isPreviewOpen, setIsPreviewOpen] = React.useState(false);
    return { setContainerEl: vi.fn(), isNarrowMode: mockNarrow, isPreviewOpen, setIsPreviewOpen };
  }
}));

vi.mock('../../hooks/useAddFormDirty', () => ({
  useAddFormDirty: () => false
}));

// collectCarryover（Shell 内で組み立てる持ち越しペイロード）を捕まえて直接呼べるようにする
let capturedCollectCarryover: (() => unknown) | undefined;
vi.mock('../../hooks/useUnsavedChangesGuard', () => ({
  useUnsavedChangesGuard: (args: { collectCarryover?: () => unknown }) => {
    capturedCollectCarryover = args.collectCarryover;
    return {
      isBlocked: false,
      cancel: vi.fn(),
      proceed: vi.fn(),
      proceedWithCarryover: vi.fn(),
      destinationKind: 'other'
    };
  }
}));

// 持ち越された記事の下書き（Provider の peekArticleDrafts が返す）
let mockPeekedDrafts: ArticleDraftsState | null = null;
const mockClearArticleDrafts = vi.fn();
vi.mock('../../contexts/AddFormCarryoverContext', () => ({
  useAddFormCarryover: () => ({
    setPending: vi.fn(),
    peekArticleDrafts: () => mockPeekedDrafts,
    clearArticleDrafts: mockClearArticleDrafts
  })
}));

vi.mock('./ConfirmCreateDialog', () => ({
  ConfirmCreateDialog: ({ open }: { open: boolean }) =>
    open ? <div>ConfirmCreateDialog</div> : null
}));

vi.mock('../common/UnsavedChangesModal', () => ({
  UnsavedChangesModal: ({ open }: { open: boolean }) =>
    open ? <div>UnsavedChangesModal</div> : null
}));

vi.mock('../add-purchase/VariantForm', () => ({
  VariantForm: () => <div>VariantForm</div>
}));

// ファイルのあるスロットで解析ダイアログが非同期に開き、操作を塞ぐのを避ける
let hideMetadataDialog = false;
vi.mock('./metadata-import/MetadataImportDialog', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./metadata-import/MetadataImportDialog')>();
  return {
    MetadataImportDialog: (props: React.ComponentProps<typeof actual.MetadataImportDialog>) =>
      hideMetadataDialog ? null : <actual.MetadataImportDialog {...props} />
  };
});

vi.mock('../add-purchase/NewTagDialog', () => ({
  NewTagDialog: () => null
}));

// 閉じている間は描かない（開閉で中身が変わるのを確かめる）
vi.mock('../BottomSheet', () => ({
  BottomSheet: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? <div data-testid='bottom-sheet'>{children}</div> : null
}));

// 左列の記事タブ（articleTab）をキャプチャし、active の間は挿入元（body）を描く。描画回数も数える
type CapturedArticleTab = {
  count: number;
  active: boolean;
  onSelect: () => void;
  onLeave: () => void;
  body: React.ReactNode;
};
let capturedArticleTab: CapturedArticleTab | undefined;
const leftColumnRenders = vi.fn();
vi.mock('./ContentPreviewAndFiles', () => ({
  ContentPreviewAndFiles: ({
    previewProps,
    articleTab
  }: {
    previewProps: Record<string, unknown>;
    articleTab?: CapturedArticleTab;
  }) => {
    capturedPreviewProps = previewProps ?? {};
    capturedArticleTab = articleTab;
    leftColumnRenders();
    return (
      <div>
        ContentPreviewAndFiles
        {articleTab?.active && articleTab.body}
      </div>
    );
  }
}));

vi.mock('./scrollToFirstError', () => ({ scrollToFirstError: vi.fn() }));

vi.mock('../common/ContentCardPreview', () => ({
  ContentCardPreview: () => <div>ContentCardPreview</div>
}));

vi.mock('../add-purchase/FileSlotTabs', () => ({
  FileSlotTabs: () => <div>FileSlotTabs</div>
}));

const mainSlot: FileSlot = {
  id: 'main',
  type: 'main',
  files: [],
  label: '',
  contentTypeId: ''
};

const variantSlot: FileSlot = {
  id: 'v1',
  type: 'variant',
  files: [],
  label: '',
  contentTypeId: ''
};

function makeProps(overrides: Record<string, unknown> = {}) {
  const form = {
    error: null,
    setError: vi.fn(),
    isSubmitting: false,
    formErrors: {},
    title: '',
    score: null,
    contentTypeId: '',
    maturityRatingId: '',
    platformId: '' as const,
    releaseDate: '',
    newTagDialog: null,
    closeNewTagDialog: vi.fn(),
    handleNewTagConfirm: vi.fn(),
    allTags: [],
    tagCategories: [],
    variantErrors: new Set<string>(),
    clearVariantError: vi.fn(),
    creators: [],
    tags: [],
    masterData: {
      contentTypes: [],
      maturityRatings: [],
      platforms: [],
      creatorTypes: [],
      tagCategories: [],
      archiveTypeAssignments: []
    }
  };
  const files = {
    fileSlots: [mainSlot],
    selectedSlotId: 'main',
    setSelectedSlotId: vi.fn(),
    updateSlot: vi.fn(),
    removeFile: vi.fn(),
    clearSlotFiles: vi.fn(),
    resetSlots: vi.fn(),
    mainSlotZipHasNonImages: null,
    previewUrls: new Map(),
    zipContents: new Map(),
    expandedZips: new Set(),
    setExpandedZips: vi.fn(),
    collapsedZips: new Set(),
    setCollapsedZips: vi.fn(),
    addVariantSlot: vi.fn(),
    removeSlot: vi.fn(),
    dragOverSlotId: null,
    variantDropZoneDragOver: false,
    setVariantDropZoneDragOver: vi.fn(),
    slotListHeights: {}
  };
  const page = {
    selectedSlot: mainSlot,
    isConfirmOpen: false,
    setIsConfirmOpen: vi.fn(),
    handleOpenConfirm: vi.fn(),
    handleConfirmed: vi.fn(),
    successMessage: null,
    setSuccessMessage: vi.fn(),
    handleClearFiles: vi.fn()
  };
  const handlers = {
    activePreviewUrl: '',
    handlePreviewFile: vi.fn(),
    handleSetThumbnailFromCard: vi.fn(),
    handleClearSlot: vi.fn(),
    handleClearThumbnail: vi.fn(),
    handleRemoveFile: vi.fn()
  };
  return {
    form,
    files,
    page,
    handlers,
    previewProps: { title: '' },
    errorFieldOrder: ['title'],
    errorFieldIds: { title: 'field-title' },
    mainFormSlot: vi.fn(() => <div>MainFormSlot</div>),
    ...overrides
  };
}

describe('AddContentShell', () => {
  beforeEach(() => {
    capturedPreviewProps = {};
    capturedCollectCarryover = undefined;
    mockSearchParams = new URLSearchParams();
    mockGetCollectedResolved.mockReset();
  });

  it('ErrorBanner を表示する（error がある場合）', () => {
    const props = makeProps({ form: { ...makeProps().form, error: 'エラーメッセージ' } });
    render(<AddContentShell {...(props as unknown as Parameters<typeof AddContentShell>[0])} />);
    expect(screen.getByText('エラーメッセージ')).toBeInTheDocument();
  });

  it('SuccessBanner を表示する（successMessage がある場合）', () => {
    const props = makeProps({ page: { ...makeProps().page, successMessage: '登録しました' } });
    render(<AddContentShell {...(props as unknown as Parameters<typeof AddContentShell>[0])} />);
    expect(screen.getByText('登録しました')).toBeInTheDocument();
  });

  it('selectedSlot が main のとき mainFormSlot を呼び出す', () => {
    const props = makeProps();
    render(<AddContentShell {...(props as unknown as Parameters<typeof AddContentShell>[0])} />);
    expect(screen.getByText('MainFormSlot')).toBeInTheDocument();
    expect(props.mainFormSlot).toHaveBeenCalledWith(
      expect.objectContaining({ carryoverSlot: expect.anything() })
    );
  });

  it('EntitySuggestionsProvider を張っており mainFormSlot の中まで候補が届く', async () => {
    const props = makeProps({ mainFormSlot: () => <EntitySuggestionsProbe /> });
    render(<AddContentShell {...(props as unknown as Parameters<typeof AddContentShell>[0])} />);
    expect(await screen.findByText('候補作者A')).toBeInTheDocument();
  });

  it('記事の保存を setBeforeEnqueue へ 1 度だけ登録し、外すと null にする', () => {
    const setBeforeEnqueue = vi.fn();
    const base = makeProps();
    const props = {
      ...base,
      page: { ...base.page, setBeforeEnqueue }
    } as unknown as Parameters<typeof AddContentShell>[0];
    const { rerender, unmount } = render(<AddContentShell {...props} />);
    rerender(<AddContentShell {...props} />);
    expect(setBeforeEnqueue).toHaveBeenCalledTimes(1);
    expect(setBeforeEnqueue).toHaveBeenLastCalledWith(expect.any(Function));
    unmount();
    expect(setBeforeEnqueue).toHaveBeenLastCalledWith(null);
  });

  it('selectedSlot が variant のとき VariantForm を描画する', () => {
    const props = makeProps({ page: { ...makeProps().page, selectedSlot: variantSlot } });
    render(<AddContentShell {...(props as unknown as Parameters<typeof AddContentShell>[0])} />);
    expect(screen.getByText('VariantForm')).toBeInTheDocument();
    expect(screen.queryByText('MainFormSlot')).not.toBeInTheDocument();
  });

  it('isConfirmOpen が true のとき ConfirmCreateDialog を表示する', () => {
    const props = makeProps({ page: { ...makeProps().page, isConfirmOpen: true } });
    render(<AddContentShell {...(props as unknown as Parameters<typeof AddContentShell>[0])} />);
    expect(screen.getByText('ConfirmCreateDialog')).toBeInTheDocument();
  });

  it('FormFooter が描画される', () => {
    const props = makeProps();
    render(<AddContentShell {...(props as unknown as Parameters<typeof AddContentShell>[0])} />);
    expect(screen.getByText('作品を作成')).toBeInTheDocument();
  });

  it('外側コンテナが safe-area フラッシュクラスを持つ', () => {
    const props = makeProps();
    const { container } = render(
      <AddContentShell {...(props as unknown as Parameters<typeof AddContentShell>[0])} />
    );
    expect(container.firstElementChild?.className ?? '').toContain('safe-area-inset-left');
    // スマホ（画面幅 700px 未満）は外の余白を外し、フォームを全幅にする（承認済み案 B）
    expect(container.firstElementChild?.className.split(/\s+/)).toEqual(
      expect.arrayContaining(['max-[700px]:pl-0', 'max-[700px]:pr-0'])
    );
  });

  it('レイアウトの @container は名前付き（shell）で、右パネルのカード切り替えが測れる', () => {
    const props = makeProps();
    const { container } = render(
      <AddContentShell {...(props as unknown as Parameters<typeof AddContentShell>[0])} />
    );
    expect(container.querySelector('.\\@container\\/shell')).not.toBeNull();
  });

  describe('previewProps のスロット切り替え', () => {
    const masterData = {
      contentTypes: [{ id: 'manga', name: '漫画' }],
      maturityRatings: [{ id: 'r18', name: 'R18' }],
      creatorTypes: [{ id: 'author', name: '著者' }],
      platforms: [],
      tagCategories: [],
      archiveTypeAssignments: []
    };

    it('main 選択時: 渡された previewProps.title がそのまま使われる', () => {
      const props = makeProps({
        previewProps: { title: 'メインタイトル', score: null, creators: [], tags: [] }
      });
      render(<AddContentShell {...(props as unknown as Parameters<typeof AddContentShell>[0])} />);
      expect(capturedPreviewProps.title).toBe('メインタイトル');
    });

    it('選択中スロットに手元のファイルがあればカードへファイル一覧を開く口を渡す', () => {
      const withFile = { ...mainSlot, files: [new File(['x'], 'a.png', { type: 'image/png' })] };
      const props = makeProps({
        files: { ...makeProps().files, fileSlots: [withFile] },
        page: { ...makeProps().page, selectedSlot: withFile },
        // 手元ファイルがあると取り込みダイアログの要否判定が形式の候補を読む
        compatibleContentTypes: []
      });
      render(<AddContentShell {...(props as unknown as Parameters<typeof AddContentShell>[0])} />);
      expect(capturedPreviewProps.onOpenFileList).toBeTypeOf('function');
    });

    it('手元のファイルが無ければカードへファイル一覧を開く口を渡さない', () => {
      const props = makeProps();
      render(<AddContentShell {...(props as unknown as Parameters<typeof AddContentShell>[0])} />);
      expect(capturedPreviewProps.onOpenFileList).toBeUndefined();
    });

    it('variant 選択時: スロットの label が previewProps.title になる', () => {
      const variant = { ...variantSlot, label: 'バリアントラベル', contentTypeId: 'manga' };
      const props = makeProps({
        form: { ...makeProps().form, title: 'メインタイトル', masterData },
        previewProps: { title: 'メインタイトル', score: null, creators: [], tags: [] },
        page: { ...makeProps().page, selectedSlot: variant },
        files: { ...makeProps().files, fileSlots: [mainSlot, variant], selectedSlotId: 'v1' }
      });
      render(<AddContentShell {...(props as unknown as Parameters<typeof AddContentShell>[0])} />);
      expect(capturedPreviewProps.title).toBe('バリアントラベル');
    });

    it('variant 選択時: contentTypeName が masterData から解決される', () => {
      const variant = { ...variantSlot, contentTypeId: 'manga' };
      const props = makeProps({
        form: { ...makeProps().form, masterData },
        page: { ...makeProps().page, selectedSlot: variant },
        files: { ...makeProps().files, fileSlots: [mainSlot, variant], selectedSlotId: 'v1' }
      });
      render(<AddContentShell {...(props as unknown as Parameters<typeof AddContentShell>[0])} />);
      expect(capturedPreviewProps.contentTypeName).toBe('漫画');
    });

    it('variant 選択時: seriesName / publisherName / platformName が含まれない', () => {
      const variant = { ...variantSlot, contentTypeId: '' };
      const props = makeProps({
        previewProps: {
          title: 'main',
          score: null,
          creators: [],
          tags: [],
          seriesName: 'シリーズ',
          publisherName: '出版社',
          platformName: 'サンプルストアA'
        },
        page: { ...makeProps().page, selectedSlot: variant },
        files: { ...makeProps().files, fileSlots: [mainSlot, variant], selectedSlotId: 'v1' }
      });
      render(<AddContentShell {...(props as unknown as Parameters<typeof AddContentShell>[0])} />);
      expect(capturedPreviewProps.seriesName).toBeUndefined();
      expect(capturedPreviewProps.publisherName).toBeUndefined();
      expect(capturedPreviewProps.platformName).toBeUndefined();
    });
  });

  describe('採録からの取り込み', () => {
    const RESOLVED = makeCollectedResolved({
      collected: {
        id: 1,
        platformId: 3,
        platform: 'サイトA',
        externalId: 'RJ01',
        url: 'https://example.test/item/RJ01',
        payload: { title: '魔女の旅', creators: [], tagNames: [] }
      }
    });

    it('?collected が無ければ採録のダイアログもバナーも出ず、resolved も取りに行かない', () => {
      const props = makeProps();
      render(<AddContentShell {...(props as unknown as Parameters<typeof AddContentShell>[0])} />);
      expect(mockGetCollectedResolved).not.toHaveBeenCalled();
      expect(screen.queryByText(/採録「/)).not.toBeInTheDocument();
      expect(screen.queryByText('作品情報の確認')).not.toBeInTheDocument();
    });

    it('?collected=1 なら resolved を取得して採録のダイアログが開く', async () => {
      mockSearchParams = new URLSearchParams('collected=1');
      mockGetCollectedResolved.mockResolvedValue(RESOLVED);
      const props = makeProps();
      render(<AddContentShell {...(props as unknown as Parameters<typeof AddContentShell>[0])} />);

      expect(await screen.findByText('採録（サイトA）· RJ01')).toBeInTheDocument();
      expect(mockGetCollectedResolved).toHaveBeenCalledWith(1, undefined);
    });
  });

  describe('持ち越し（collectCarryover）', () => {
    it('作品ファイル（束）は持ち越さない（withoutCollectedFiles を通す）', () => {
      const collectedMainSlot: FileSlot = {
        ...mainSlot,
        collectedFiles: {
          collectedId: 1,
          setId: 1,
          kind: 'images',
          fileCount: 3,
          totalBytes: 300,
          exts: ['jpg'],
          platformName: 'サイトA',
          externalId: 'RJ01'
        }
      };
      const props = makeProps({
        files: { ...makeProps().files, fileSlots: [collectedMainSlot] }
      });
      render(<AddContentShell {...(props as unknown as Parameters<typeof AddContentShell>[0])} />);

      expect(capturedCollectCarryover).toBeDefined();
      const payload = capturedCollectCarryover?.() as { fileSlots: FileSlot[] };
      expect(payload.fileSlots[0].collectedFiles).toBeUndefined();
      // 他のフィールドは持ち越す
      expect(payload.fileSlots[0].id).toBe('main');
    });
  });

  describe('持ち越し（記事の下書き）', () => {
    const draft = (key: string, over: Partial<ArticleDraft> = {}): ArticleDraft => ({
      key,
      articleId: null,
      origin: 'manual',
      collectedId: null,
      form: { ...EMPTY_ARTICLE_FORM, title: key, body: `本文${key}` },
      initial: EMPTY_ARTICLE_FORM,
      target: 'child',
      summary: { label: key },
      removed: false,
      ...over
    });
    const renderShell = (strict = false) => {
      const el = (
        <AddContentShell {...(makeProps() as unknown as Parameters<typeof AddContentShell>[0])} />
      );
      return render(strict ? <React.StrictMode>{el}</React.StrictMode> : el);
    };
    type Payload = { articleDrafts?: ArticleDraftsState };

    beforeEach(() => {
      mockPeekedDrafts = null;
      mockClearArticleDrafts.mockClear();
    });
    afterEach(() => {
      mockPeekedDrafts = null;
    });

    it('持ち越しが無ければ何も起きず、payload にも下書きを載せない', () => {
      renderShell();
      expect(capturedArticleTab!.count).toBe(0);
      expect((capturedCollectCarryover?.() as Payload).articleDrafts).toBeUndefined();
    });

    it('持ち越し先で下書きが復元され、受け取ったら Provider から消す。記事タブは閉じたまま', () => {
      mockPeekedDrafts = { drafts: [draft('A')], activeKey: null };
      renderShell();
      expect(capturedArticleTab!.count).toBe(1);
      expect(capturedArticleTab!.active).toBe(false);
      expect(mockClearArticleDrafts).toHaveBeenCalled();
      act(() => capturedArticleTab!.onSelect());
      // タブを開くと先頭が選ばれる
      expect(screen.getByRole('textbox', { name: '本文' })).toHaveValue('本文A');
    });

    it('StrictMode（初期化・effect の二重実行）でも下書きは 1 件ずつ受ける', () => {
      mockPeekedDrafts = { drafts: [draft('A'), draft('B')], activeKey: null };
      renderShell(true);
      expect(capturedArticleTab!.count).toBe(2);
    });

    it('持ち越すのは手書きの dirty な新規だけ（採録由来・空の新規・選択は載せない）', () => {
      mockPeekedDrafts = {
        drafts: [
          draft('keep'),
          draft('collected', { origin: 'collectedPost', collectedId: 3 }),
          draft('empty', { form: EMPTY_ARTICLE_FORM, summary: { label: '' } })
        ],
        activeKey: 'keep'
      };
      renderShell();
      const payload = capturedCollectCarryover?.() as Payload;
      expect(payload.articleDrafts?.drafts.map((d) => d.key)).toEqual(['keep']);
      expect(payload.articleDrafts?.activeKey).toBeNull();
    });
  });

  describe('記事タブ', () => {
    const asProps = (p: ReturnType<typeof makeProps>) =>
      p as unknown as Parameters<typeof AddContentShell>[0];
    const withFile = () => {
      const base = makeProps();
      return makeProps({
        form: { ...base.form, title: '作品', contentTypeId: 'manga' },
        files: { ...base.files, fileSlots: [{ ...mainSlot, files: [new File(['x'], 'a.png')] }] },
        platformKind: 'purchase',
        compatibleContentTypes: [{ id: 'manga', name: '漫画' }],
        mainFormSlot: vi.fn(() => <input data-testid='amount' />)
      });
    };
    const open = () => act(() => capturedArticleTab!.onSelect());
    // 記事の追加はタブ行の「+」が担う（右パネルには追加の口が無い）
    const addArticle = async () => {
      await userEvent.click(screen.getByRole('button', { name: '追加' }));
      await userEvent.click(screen.getByRole('menuitem', { name: /記事を追加/ }));
    };

    beforeEach(() => {
      leftColumnRenders.mockClear();
      capturedArticleTab = undefined;
      hideMetadataDialog = true;
      vi.stubGlobal(
        'URL',
        Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() })
      );
    });

    afterEach(() => {
      hideMetadataDialog = false;
    });

    it('記事タブを開いても既存フォームは外さず hidden で残り、入力が消えない。閉じると戻る', async () => {
      render(<AddContentShell {...asProps(withFile())} />);
      const before = screen.getByTestId('amount');
      fireEvent.change(before, { target: { value: '1200' } });
      open();
      const amount = screen.getByTestId('amount');
      expect(amount).toBe(before);
      expect(amount).toHaveValue('1200');
      expect(amount.closest('.hidden')).not.toBeNull();
      expect(screen.getByText('記事を選ぶと編集できます')).toBeInTheDocument();
      act(() => capturedArticleTab!.onLeave());
      expect(screen.queryByText('記事を選ぶと編集できます')).toBeNull();
      expect(screen.getByTestId('amount')).toHaveValue('1200');
      expect(screen.getByTestId('amount').closest('.hidden')).toBeNull();
    });

    it('記事を追加すると件数バッジ用の count が増える。挿入元の押下で本文に入る', async () => {
      render(<AddContentShell {...asProps(withFile())} />);
      expect(capturedArticleTab!.count).toBe(0);
      open();
      await addArticle();
      expect(capturedArticleTab!.count).toBe(1);
      await userEvent.click(await screen.findByRole('button', { name: 'a.png' }));
      expect(screen.getByRole('textbox', { name: '本文' })).toHaveValue(
        '![a.png](ta:pending/main/f/a.png)'
      );
    });

    it('見出しも dirty も変わらない打鍵では左列も Shell 内側も再レンダーされない', async () => {
      render(<AddContentShell {...asProps(withFile())} />);
      open();
      await addArticle();
      const body = screen.getByRole('textbox', { name: '本文' });
      await userEvent.type(body, 'あ'.repeat(45));
      leftColumnRenders.mockClear();
      await userEvent.type(body, 'いうえお');
      expect(leftColumnRenders).not.toHaveBeenCalled();
    });

    it('記事タブ中のフッターは案内を出し、「本体の編集に戻る」を出さない', () => {
      const base = withFile();
      const variant = { ...mainSlot, id: 'v1', type: 'variant' as const };
      const props = { ...base, page: { ...base.page, selectedSlot: variant } };
      render(<AddContentShell {...asProps(props)} />);
      expect(screen.getByRole('button', { name: '本体の編集に戻る' })).toBeInTheDocument();
      open();
      expect(screen.queryByRole('button', { name: '本体の編集に戻る' })).toBeNull();
      expect(screen.getByText('作品の追加時に、記事もまとめて保存されます')).toBeInTheDocument();
    });

    it('作品側の検証で落ちたら記事タブを閉じてから、rAF 2 回でスクロールする', () => {
      const raf = vi
        .spyOn(window, 'requestAnimationFrame')
        .mockImplementation((cb: FrameRequestCallback) => (cb(0), 0));
      const base = withFile();
      const props = {
        ...base,
        page: { ...base.page, handleOpenConfirm: vi.fn((onError: () => void) => onError()) }
      };
      render(<AddContentShell {...asProps(props)} />);
      open();
      act(() => screen.getByRole('button', { name: '作品を作成' }).click());
      expect(screen.queryByText('記事を選ぶと編集できます')).toBeNull();
      expect(raf).toHaveBeenCalledTimes(2);
      expect(scrollToFirstError).toHaveBeenCalled();
      raf.mockRestore();
    });

    it('タブが閉じているときは今の動きのまま（すぐスクロール）', () => {
      const base = withFile();
      const props = {
        ...base,
        page: { ...base.page, handleOpenConfirm: vi.fn((onError: () => void) => onError()) }
      };
      vi.mocked(scrollToFirstError).mockClear();
      render(<AddContentShell {...asProps(props)} />);
      act(() => screen.getByRole('button', { name: '作品を作成' }).click());
      expect(scrollToFirstError).toHaveBeenCalledTimes(1);
    });

    it('記事の検証で落ちたら確認を開かず、記事タブを開いて該当の下書きを選ぶ', async () => {
      const base = withFile();
      const handleOpenConfirm = vi.fn();
      const props = { ...base, page: { ...base.page, handleOpenConfirm } };
      render(<AddContentShell {...asProps(props)} />);
      open();
      await addArticle();
      // 題名はタブのラベルで付ける。題だけ入れて本文は空にする
      await userEvent.click(screen.getByRole('button', { name: 'タブのメニュー' }));
      await userEvent.click(await screen.findByRole('menuitem', { name: 'ラベルを編集' }));
      await userEvent.type(screen.getByRole('textbox', { name: 'ラベル' }), '題だけ{Enter}');
      act(() => capturedArticleTab!.onLeave());
      expect(screen.queryByRole('textbox', { name: '本文' })).toBeNull();
      act(() => screen.getByRole('button', { name: '作品を作成' }).click());
      expect(handleOpenConfirm).not.toHaveBeenCalled();
      expect(base.form.setError).toHaveBeenCalledWith('記事「題だけ」: 本文を入力してください');
      expect(screen.getByRole('textbox', { name: '本文' })).toBeInTheDocument();
    });
  });

  describe('本体が記事（案 B-a）', () => {
    const asProps = (p: ReturnType<typeof makeProps>) =>
      p as unknown as Parameters<typeof AddContentShell>[0];
    const articleProps = () => {
      const base = makeProps();
      const handleOpenConfirm = vi.fn();
      return makeProps({
        form: {
          ...base.form,
          contentTypeId: 'article',
          setContentTypeId: vi.fn(),
          setTitle: vi.fn()
        },
        page: { ...base.page, handleOpenConfirm }
      });
    };

    it('本体が記事なら「情報 / 本文」を出し、既定は情報（フォームを見せる）', async () => {
      render(<AddContentShell {...asProps(articleProps())} />);
      expect(await screen.findByRole('tab', { name: '情報' })).toHaveAttribute(
        'aria-selected',
        'true'
      );
      expect(screen.getByText('MainFormSlot')).toBeVisible();
    });

    it('「本文」にするとエディタ（元 URL なし）が出て、フォームは隠れる。「情報で編集」で戻る', async () => {
      render(<AddContentShell {...asProps(articleProps())} />);
      await userEvent.click(await screen.findByRole('tab', { name: '本文' }));
      expect(await screen.findByRole('textbox', { name: '本文' })).toBeInTheDocument();
      expect(screen.queryByLabelText('元 URL')).toBeNull();
      expect(screen.getByText('MainFormSlot').closest('.hidden')).not.toBeNull();
      await userEvent.click(screen.getByRole('button', { name: '情報で編集' }));
      expect(screen.getByRole('tab', { name: '情報' })).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByText('MainFormSlot').closest('.hidden')).toBeNull();
    });

    it('本文が空なら確認を開かず「本文」へ移る', async () => {
      const props = articleProps();
      render(<AddContentShell {...asProps(props)} />);
      await screen.findByRole('tab', { name: '情報' });
      act(() => screen.getByRole('button', { name: '作品を作成' }).click());
      expect(props.page.handleOpenConfirm).not.toHaveBeenCalled();
      expect(screen.getByRole('tab', { name: '本文' })).toHaveAttribute('aria-selected', 'true');
      expect(await screen.findByRole('alert')).toHaveTextContent('本文を入力してください');
    });

    it('本文があれば確認へ進む', async () => {
      const props = articleProps();
      render(<AddContentShell {...asProps(props)} />);
      await userEvent.click(await screen.findByRole('tab', { name: '本文' }));
      fireEvent.change(await screen.findByRole('textbox', { name: '本文' }), {
        target: { value: '本文です' }
      });
      act(() => screen.getByRole('button', { name: '作品を作成' }).click());
      expect(props.page.handleOpenConfirm).toHaveBeenCalledTimes(1);
    });

    it('本体が記事でなければセグメントは出さない', () => {
      render(<AddContentShell {...asProps(makeProps())} />);
      expect(screen.queryByRole('tab', { name: '情報' })).toBeNull();
    });
  });

  describe('全幅のタブ行', () => {
    it('スロットがタブになり、+ の「記事を追加」で記事のタブが増えて記事タブが開く', async () => {
      render(
        <AddContentShell {...(makeProps() as unknown as Parameters<typeof AddContentShell>[0])} />
      );
      const row = screen.getAllByRole('tablist')[0];
      expect(within(row).getByRole('tab', { name: 'main' })).toHaveAttribute(
        'aria-selected',
        'true'
      );
      await userEvent.click(within(row.parentElement!).getByRole('button', { name: '追加' }));
      await userEvent.click(screen.getByRole('menuitem', { name: /記事を追加/ }));
      expect(capturedArticleTab!.active).toBe(true);
      expect(within(row).getByRole('tab', { name: /variant1/ })).toHaveAttribute(
        'aria-selected',
        'true'
      );
      expect(within(row).getByRole('tab', { name: 'main' })).toHaveAttribute(
        'aria-selected',
        'false'
      );
    });
  });

  describe('採録の記事本文を許可した状態の戻し', () => {
    it('記事が 1 件も無くなったら setAllowEmptyMain(false)。1 件でも残る間は戻さない', async () => {
      const base = makeProps();
      const setAllowEmptyMain = vi.fn();
      const props = makeProps({ form: { ...base.form, setAllowEmptyMain } });
      render(<AddContentShell {...(props as unknown as Parameters<typeof AddContentShell>[0])} />);
      const add = async () => {
        await userEvent.click(screen.getByRole('button', { name: '追加' }));
        await userEvent.click(screen.getByRole('menuitem', { name: /記事を追加/ }));
      };
      await add();
      setAllowEmptyMain.mockClear();
      await add();
      expect(setAllowEmptyMain).not.toHaveBeenCalled();
      // 削除はタブ行の選択中のタブの「⋯ → このタブを削除」が担う（最後の記事のタブを選んで消す）
      const removeLastArticle = async () => {
        const tabs = screen.getAllByRole('tab');
        await userEvent.click(tabs[tabs.length - 1]);
        await userEvent.click(screen.getByRole('button', { name: 'タブのメニュー' }));
        await userEvent.click(await screen.findByRole('menuitem', { name: 'このタブを削除' }));
      };
      await removeLastArticle();
      expect(setAllowEmptyMain).not.toHaveBeenCalled();
      await removeLastArticle();
      expect(setAllowEmptyMain).toHaveBeenLastCalledWith(false);
    });
  });

  describe('SP のタブ行とファイルボタン', () => {
    const asProps = (p: ReturnType<typeof makeProps>) =>
      p as unknown as Parameters<typeof AddContentShell>[0];
    const withVariant = () => {
      const base = makeProps();
      const variant = { ...mainSlot, id: 'v1', type: 'variant' as const, label: '水着' };
      return makeProps({ files: { ...base.files, fileSlots: [mainSlot, variant] } });
    };
    const row = () => screen.getAllByRole('tablist')[0];

    beforeEach(() => {
      mockNarrow = true;
    });
    afterEach(() => {
      mockNarrow = false;
    });

    it('狭い幅でもタブ行が出て（横スクロールの narrow）、旧来の「スロットと記事」の列は無い', () => {
      render(<AddContentShell {...asProps(withVariant())} />);
      expect(row()).toHaveClass('flex-nowrap', 'overflow-x-auto');
      expect(screen.queryByRole('tablist', { name: 'スロットと記事' })).toBeNull();
      expect(within(row()).getByRole('tab', { name: 'main' })).toHaveAttribute(
        'aria-selected',
        'true'
      );
      expect(within(row()).getByRole('tab', { name: '水着' })).toBeInTheDocument();
    });

    it('PC 幅では「ファイル」を出さない', () => {
      mockNarrow = false;
      render(<AddContentShell {...asProps(withVariant())} />);
      expect(screen.queryByRole('button', { name: 'ファイル' })).toBeNull();
    });

    it('フォームの見出し行にプレビューのボタンは無い', () => {
      render(<AddContentShell {...asProps(withVariant())} />);
      expect(screen.queryByRole('button', { name: /プレビュー/ })).toBeNull();
    });

    it('タブを押すとスロットを選択して記事タブを閉じ、「+」の記事を追加すると記事のタブになる', async () => {
      const props = withVariant();
      render(<AddContentShell {...asProps(props)} />);
      act(() => within(row()).getByRole('tab', { name: '水着' }).click());
      expect(props.files.setSelectedSlotId).toHaveBeenCalledWith('v1');
      await userEvent.click(screen.getByRole('button', { name: '追加' }));
      await userEvent.click(screen.getByRole('menuitem', { name: /記事を追加/ }));
      expect(capturedArticleTab!.active).toBe(true);
    });

    it('「ファイル」でシートが開き、差分のタブではファイル一覧とプレビューが入る', async () => {
      const base = withVariant();
      const props = makeProps({
        files: { ...base.files, selectedSlotId: 'v1' },
        page: { ...base.page, selectedSlot: base.files.fileSlots[1] }
      });
      render(<AddContentShell {...asProps(props)} />);
      expect(screen.queryByText('FileSlotTabs')).toBeNull();
      await userEvent.click(screen.getByRole('button', { name: 'ファイル' }));
      expect(screen.getByText('FileSlotTabs')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'ファイル' })).toBeInTheDocument();
    });

    it('本体が空のタブでは、シートのファイル一覧の代わりに入口（ファイルを選ぶ）が入り、「記事を書く」ボタンは無い', async () => {
      render(<AddContentShell {...asProps(withVariant())} />);
      await userEvent.click(screen.getByRole('button', { name: 'ファイル' }));
      expect(screen.queryByText('FileSlotTabs')).toBeNull();
      expect(screen.getByText('ファイルを選ぶ')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '記事を書く' })).toBeNull();
    });

    it('記事のタブでは「ファイル」が挿入元のシートを開く（ファイル一覧は出さない）', async () => {
      render(<AddContentShell {...asProps(withVariant())} />);
      act(() => capturedArticleTab!.onSelect());
      await userEvent.click(screen.getByRole('button', { name: 'ファイル' }));
      expect(screen.getByRole('heading', { name: '画像・ファイルを挿入' })).toBeInTheDocument();
      expect(screen.queryByText('FileSlotTabs')).toBeNull();
    });

    it('PC から SP 幅へ縮めても記事タブのまま、本文の textarea は作り直されず本文が保たれる', async () => {
      mockNarrow = false;
      const props = asProps(withVariant());
      const { rerender } = render(<AddContentShell {...props} />);
      act(() => capturedArticleTab!.onSelect());
      await userEvent.click(screen.getByRole('button', { name: '追加' }));
      await userEvent.click(screen.getByRole('menuitem', { name: /記事を追加/ }));
      const textarea = screen.getByRole('textbox', { name: '本文' }) as HTMLTextAreaElement;
      fireEvent.change(textarea, { target: { value: '書きかけ' } });
      textarea.setSelectionRange(2, 2);
      mockNarrow = true;
      rerender(<AddContentShell {...props} />);
      const after = screen.getByRole('textbox', { name: '本文' }) as HTMLTextAreaElement;
      expect(after).toBe(textarea);
      expect(after.value).toBe('書きかけ');
      expect(after.selectionStart).toBe(2);
      expect(screen.getByRole('button', { name: 'ファイル' })).toBeInTheDocument();
    });
  });
});
