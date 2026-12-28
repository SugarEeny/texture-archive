import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { EditContentShell } from './EditContentShell';
import { useArticleDraftsList } from '../../contexts/ArticleDraftsContext';
import { useEntitySuggestions } from '../../contexts/useEntitySuggestions';
import type { Api, EntitySuggestions } from '../../services/api';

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
const mockGetCollectedList = vi.fn();
const mockGetArticleBody = vi.fn();
const mockGetPageMetas = vi.fn();
const mockGetContent = vi.fn();
const mockPromote = vi.fn();
const mockNavigate = vi.fn();
vi.mock('../../services/api', async (importOriginal) => {
  const actual = await importOriginal<{ api: Api }>();
  return {
    ...actual,
    api: {
      ...actual.api,
      getPeopleSuggestions: vi.fn(async () => peopleSuggestions),
      getSeriesSuggestions: vi.fn(async () => []),
      getCollectedResolved: (...args: unknown[]) => mockGetCollectedResolved(...args),
      getCollectedList: (...args: unknown[]) => mockGetCollectedList(...args),
      // 記事タブ: 既存記事の遅延読み込みと、保存済みのページ挿入元
      getArticleBody: (...args: unknown[]) => mockGetArticleBody(...args),
      getContentPageMetas: (...args: unknown[]) => mockGetPageMetas(...args),
      getContent: (...args: unknown[]) => mockGetContent(...args),
      promoteContent: (...args: unknown[]) => mockPromote(...args)
    }
  };
});

/** `?collected=` の有無。採録由来の配線はここから始まる */
let mockSearchParams = new URLSearchParams();

/** Shell が EntitySuggestionsProvider を張っているかを extraSectionSlot 側から観測する */
function ListProbe() {
  const list = useArticleDraftsList();
  React.useEffect(() => {
    capturedList = list;
  });
  return null;
}

function EntitySuggestionsProbe() {
  const { creators, isLoaded } = useEntitySuggestions();
  return <div>{isLoaded ? creators.map((c) => c.name).join(',') : 'suggestions-loading'}</div>;
}

let capturedPreviewProps: Record<string, unknown> = {};

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useSearchParams: () => [mockSearchParams, vi.fn()],
  // 採録ダイアログの下部と状態バッジが作品へのリンクを持つ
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

let capturedGuardDirty: boolean | undefined;
vi.mock('../../hooks/useUnsavedChangesGuard', () => ({
  useUnsavedChangesGuard: (args: { isDirty: boolean }) => {
    capturedGuardDirty = args.isDirty;
    return {
      isBlocked: false,
      cancel: vi.fn(),
      proceed: vi.fn(),
      destinationKind: 'other'
    };
  }
}));

vi.mock('../../hooks/useSyncSidebarTitle', () => ({
  useSyncSidebarTitle: () => {}
}));

vi.mock('../../hooks/useSlotArchiveEntries', () => ({
  useSlotArchiveEntries: () => new Map()
}));

let capturedConfirmDiff: { articleChanges?: { removed: string[] } | null } | undefined;
vi.mock('./EditConfirmModal', () => ({
  EditConfirmModal: ({ open, diff }: { open: boolean; diff: typeof capturedConfirmDiff }) => {
    capturedConfirmDiff = diff;
    return open ? <div>EditConfirmModal</div> : null;
  }
}));

vi.mock('../common/UnsavedChangesModal', () => ({
  UnsavedChangesModal: ({ open }: { open: boolean }) =>
    open ? <div>UnsavedChangesModal</div> : null
}));

vi.mock('../add-purchase/VariantForm', () => ({
  VariantForm: () => <div>VariantForm</div>
}));

vi.mock('./EditFormCard', () => ({
  EditFormCard: ({
    children,
    headerActions
  }: {
    children: React.ReactNode;
    headerActions?: React.ReactNode;
  }) => (
    <div>
      {headerActions}
      {children}
    </div>
  )
}));

// Shell の内側（ArticleDraftsProvider の下）で描かれるので、一覧側の Context を覗いて下書きを操作する
let capturedList: ReturnType<typeof useArticleDraftsList> | undefined;
type CapturedTab = {
  active: boolean;
  onSelect: () => void;
  onLeave: () => void;
  body: React.ReactNode;
};
let capturedTab: CapturedTab | undefined;
const slotTabsRenders = vi.fn();
vi.mock('./EditSlotTabs', () => ({
  EditSlotTabs: ({ articleTab }: { articleTab?: CapturedTab }) => {
    capturedList = useArticleDraftsList();
    // 左列（articleTab あり）と BottomSheet 側（なし）の 2 か所で描かれる
    if (articleTab) {
      capturedTab = articleTab;
      slotTabsRenders();
    }
    return (
      <div>
        EditSlotTabs
        {articleTab?.active && articleTab.body}
      </div>
    );
  }
}));

// 閉じている間は描かない（開閉で中身が変わるのを確かめる）
vi.mock('../BottomSheet', () => ({
  BottomSheet: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? <div data-testid='bottom-sheet'>{children}</div> : null
}));

vi.mock('../common/ContentCardPreview', () => ({
  ContentCardPreview: (props: Record<string, unknown>) => {
    capturedPreviewProps = props;
    return <div>ContentCardPreview</div>;
  }
}));

vi.mock('../add-purchase/BasicInfoSection', () => ({
  BasicInfoSection: () => <div>BasicInfoSection</div>
}));

vi.mock('../add-purchase/CreatorSection', () => ({
  CreatorSection: () => <div>CreatorSection</div>
}));

vi.mock('../add-purchase/TagSection', () => ({
  TagSection: () => <div>TagSection</div>
}));

const mainSlot = {
  id: 'main',
  contentId: 1,
  kind: 'existing-main' as const,
  label: '',
  contentTypeId: 'manga',
  maturityRatingId: 'general',
  creators: [],
  tags: [],
  markedForDeletion: false,
  files: []
};

function makeSlots(override = {}) {
  return {
    existingSlots: [mainSlot],
    newVariantSlots: [],
    newFilesPerSlot: {},
    deletedVariantIds: [],
    selectedVariantFileSlot: null,
    initialVariantFileSlot: null,
    selectedSlotId: 'main',
    setSelectedSlotId: vi.fn(),
    updateExistingVariantSlot: vi.fn(),
    updateNewVariantSlot: vi.fn(),
    updateExistingSlotLabel: vi.fn(),
    updateNewVariantLabel: vi.fn(),
    isSlotLabelModified: vi.fn(() => false),
    resetExistingSlotLabel: vi.fn(),
    markForDeletion: vi.fn(),
    restoreVariant: vi.fn(),
    addNewVariantSlot: vi.fn(),
    removeNewVariantSlot: vi.fn(),
    hasFileChanges: false,
    hasSlotLabelChanges: false,
    hasVariantMetaChanges: false,
    files: [],
    ...override
  };
}

function makeProps(override: Record<string, unknown> = {}) {
  const form = {
    content: {
      id: 1,
      contentTypeId: 'manga',
      files: [],
      variantGroup: [],
      createdAt: '2024-01-01'
    },
    masterData: {
      contentTypes: [],
      maturityRatings: [],
      platforms: [],
      creatorTypes: [],
      tagCategories: [],
      archiveTypeAssignments: []
    },
    title: 'テストタイトル',
    contentTypeId: 'manga',
    // 実フォームは常に文字列を持つ。取り込みの現在値が日付欄を分解して読むので欠かせない
    releaseDate: '',
    error: null,
    setError: vi.fn(),
    isSubmitting: false,
    formErrors: {},
    modifiedFields: new Set<string>(),
    resetField: vi.fn(),
    creatorsModified: false,
    tagsModified: false,
    resetCreatorsToInitial: vi.fn(),
    resetTagsToInitial: vi.fn(),
    creators: [],
    tags: [],
    allTags: [],
    tagCategories: []
  };
  const page = {
    thumbnailPreview: '',
    setThumbnail: vi.fn(),
    clearThumbnail: vi.fn(),
    thumbnailModified: false,
    resetThumbnail: vi.fn(),
    isConfirmOpen: false,
    setIsConfirmOpen: vi.fn(),
    handleOpenConfirm: vi.fn(),
    handleConfirmed: vi.fn()
  };
  // withSlotLabels がバリアントの一覧を読むので空配列を持たせる
  const diff = { hasAnyChanges: false, variantDiffs: [], variantsToDelete: [] };
  return {
    form,
    slots: makeSlots(),
    page,
    diff,
    previewProps: { title: 'テスト' },
    scrollToFirstError: vi.fn(),
    compatibleContentTypes: [],
    platformTypeFilter: 'purchase' as const,
    onCancel: vi.fn(),
    extraSectionSlot: () => <div>ExtraSection</div>,
    ...override
  };
}

describe('EditContentShell', () => {
  beforeEach(() => {
    capturedPreviewProps = {};
    mockSearchParams = new URLSearchParams();
    mockGetCollectedResolved.mockReset();
    mockGetCollectedList.mockReset();
    mockGetCollectedList.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 1 });
  });

  it('ErrorBanner を表示する（error がある場合）', () => {
    const props = makeProps({ form: { ...makeProps().form, error: 'エラー' } });
    render(<EditContentShell {...(props as unknown as Parameters<typeof EditContentShell>[0])} />);
    expect(screen.getByText('エラー')).toBeInTheDocument();
  });

  it('selectedVariantFileSlot が null のとき EditFormCard+BasicInfoSection+extraSection を描画する', () => {
    const props = makeProps();
    render(<EditContentShell {...(props as unknown as Parameters<typeof EditContentShell>[0])} />);
    expect(screen.getByText('BasicInfoSection')).toBeInTheDocument();
    expect(screen.getByText('ExtraSection')).toBeInTheDocument();
  });

  it('EntitySuggestionsProvider を張っており extraSectionSlot の中まで候補が届く', async () => {
    const props = makeProps({ extraSectionSlot: () => <EntitySuggestionsProbe /> });
    render(<EditContentShell {...(props as unknown as Parameters<typeof EditContentShell>[0])} />);
    expect(await screen.findByText('候補作者A')).toBeInTheDocument();
  });

  it('selectedVariantFileSlot がある場合 VariantForm を描画する', () => {
    const variantSlot = { ...mainSlot, id: 'v1', kind: 'existing-variant' as const };
    const props = makeProps({
      slots: makeSlots({ selectedVariantFileSlot: variantSlot })
    });
    render(<EditContentShell {...(props as unknown as Parameters<typeof EditContentShell>[0])} />);
    expect(screen.getByText('VariantForm')).toBeInTheDocument();
    expect(screen.queryByText('BasicInfoSection')).not.toBeInTheDocument();
  });

  it('isConfirmOpen=true のとき EditConfirmModal を表示する', () => {
    const props = makeProps({ page: { ...makeProps().page, isConfirmOpen: true } });
    render(<EditContentShell {...(props as unknown as Parameters<typeof EditContentShell>[0])} />);
    expect(screen.getByText('EditConfirmModal')).toBeInTheDocument();
  });

  it('FormFooter に更新するボタンが描画される', () => {
    const props = makeProps();
    render(<EditContentShell {...(props as unknown as Parameters<typeof EditContentShell>[0])} />);
    expect(screen.getByText('更新する')).toBeInTheDocument();
  });

  it('外側コンテナが safe-area フラッシュクラスを持つ', () => {
    const props = makeProps();
    const { container } = render(
      <EditContentShell {...(props as unknown as Parameters<typeof EditContentShell>[0])} />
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
      <EditContentShell {...(props as unknown as Parameters<typeof EditContentShell>[0])} />
    );
    expect(container.querySelector('.\\@container\\/shell')).not.toBeNull();
  });

  describe('previewProps のスロット切り替え', () => {
    const masterData = {
      contentTypes: [{ id: 'manga', name: '漫画' }],
      maturityRatings: [],
      platforms: [],
      creatorTypes: [],
      tagCategories: [],
      archiveTypeAssignments: []
    };

    it('selectedVariantFileSlot が null のとき渡された previewProps.title を使う', () => {
      const props = makeProps({
        previewProps: {
          title: 'メインタイトル',
          score: null,
          creators: [],
          tags: [],
          thumbnailPreview: ''
        }
      });
      render(
        <EditContentShell {...(props as unknown as Parameters<typeof EditContentShell>[0])} />
      );
      expect(capturedPreviewProps.title).toBe('メインタイトル');
    });

    it('見ているスロットに選べる絵があればカードへファイル一覧を開く口を渡す', () => {
      const file = new File(['x'], 'a.png', { type: 'image/png' });
      const props = makeProps({ slots: makeSlots({ newFilesPerSlot: { main: [file] } }) });
      render(
        <EditContentShell {...(props as unknown as Parameters<typeof EditContentShell>[0])} />
      );
      expect(capturedPreviewProps.onOpenFileList).toBeTypeOf('function');
    });

    it('選べる絵が無ければカードへファイル一覧を開く口を渡さない', () => {
      const props = makeProps();
      render(
        <EditContentShell {...(props as unknown as Parameters<typeof EditContentShell>[0])} />
      );
      expect(capturedPreviewProps.onOpenFileList).toBeUndefined();
    });

    it('selectedVariantFileSlot があるときスロットの label が title になる', () => {
      const variantSlot = {
        id: 'v1',
        contentId: 2,
        kind: 'existing-variant' as const,
        label: 'バリアントラベル',
        contentTypeId: 'manga',
        maturityRatingId: '',
        creators: [],
        tags: [],
        markedForDeletion: false,
        files: [],
        score: null
      };
      const props = makeProps({
        form: { ...makeProps().form, masterData },
        previewProps: {
          title: 'メインタイトル',
          score: null,
          creators: [],
          tags: [],
          thumbnailPreview: ''
        },
        slots: makeSlots({ selectedVariantFileSlot: variantSlot, selectedSlotId: 'v1' })
      });
      render(
        <EditContentShell {...(props as unknown as Parameters<typeof EditContentShell>[0])} />
      );
      expect(capturedPreviewProps.title).toBe('バリアントラベル');
    });

    it('variant 選択時: seriesName / publisherName が含まれない', () => {
      const variantSlot = {
        id: 'v1',
        contentId: 2,
        kind: 'existing-variant' as const,
        label: 'v1',
        contentTypeId: '',
        maturityRatingId: '',
        creators: [],
        tags: [],
        markedForDeletion: false,
        files: [],
        score: null
      };
      const props = makeProps({
        previewProps: {
          title: 'main',
          score: null,
          creators: [],
          tags: [],
          thumbnailPreview: '',
          seriesName: 'シリーズ',
          publisherName: '出版社'
        },
        slots: makeSlots({ selectedVariantFileSlot: variantSlot, selectedSlotId: 'v1' })
      });
      render(
        <EditContentShell {...(props as unknown as Parameters<typeof EditContentShell>[0])} />
      );
      expect(capturedPreviewProps.seriesName).toBeUndefined();
      expect(capturedPreviewProps.publisherName).toBeUndefined();
    });
  });

  describe('採録からの取り込み', () => {
    it('「採録から取り込む」ボタンが描画される', () => {
      const props = makeProps();
      render(
        <EditContentShell {...(props as unknown as Parameters<typeof EditContentShell>[0])} />
      );
      expect(screen.getByRole('button', { name: /採録から取り込む/ })).toBeInTheDocument();
    });

    it('?collected が無ければ採録のダイアログは閉じていて、resolved も一覧も取りに行かない', () => {
      const props = makeProps();
      render(
        <EditContentShell {...(props as unknown as Parameters<typeof EditContentShell>[0])} />
      );
      expect(screen.queryByText('作品情報の確認')).not.toBeInTheDocument();
      expect(mockGetCollectedResolved).not.toHaveBeenCalled();
      expect(mockGetCollectedList).not.toHaveBeenCalled();
    });

    // 鍵一致の検索はボタンを押したときに一度だけ。当たらなければピッカーが開き、二度目は検索し直さない
    it('鍵がある作品では「採録から取り込む」で鍵一致の検索を 1 回だけ行い、無ければピッカーが開く', async () => {
      const props = makeProps({
        form: { ...makeProps().form, platformId: 3, externalId: 'RJ01' }
      });
      render(
        <EditContentShell {...(props as unknown as Parameters<typeof EditContentShell>[0])} />
      );
      const user = userEvent.setup();

      await user.click(screen.getByRole('button', { name: /採録から取り込む/ }));
      expect(await screen.findByText('採録から選ぶ')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'キャンセル' }));
      await user.click(screen.getByRole('button', { name: /採録から取り込む/ }));

      const keySearches = mockGetCollectedList.mock.calls.filter(
        ([q]) => (q as { platformId?: number })?.platformId === 3
      );
      expect(keySearches).toEqual([[{ platformId: 3, externalId: 'RJ01', pageSize: 1 }]]);
    });
  });

  describe('記事の下書き', () => {
    const asProps = (p: ReturnType<typeof makeProps>) =>
      p as unknown as Parameters<typeof EditContentShell>[0];
    const withArticles = (isSubmitting = false) => {
      const base = makeProps();
      return makeProps({
        form: {
          ...base.form,
          isSubmitting,
          content: {
            ...base.form.content,
            childVariants: [
              { id: 11, label: '紹介文', contentTypeId: 'article' },
              { id: 12, label: null, contentTypeId: 'article' }
            ]
          }
        }
      });
    };
    const updateButton = () => screen.getByRole('button', { name: '更新する' });

    it('家族の記事（子の label）の要約で下書きを初期化する。未読み込みは dirty でない', () => {
      render(<EditContentShell {...asProps(withArticles())} />);
      expect(capturedList!.items.map((i) => [i.articleId, i.heading, i.loaded, i.dirty])).toEqual([
        [11, '紹介文', false, false],
        [12, '無題の記事', false, false]
      ]);
      expect(updateButton()).toBeDisabled();
      expect(capturedGuardDirty).toBe(false);
    });

    it('本体が記事なら作品自身を本体の下書きとして先頭に足し、子の記事が続く', () => {
      const base = withArticles();
      const props = makeProps({
        form: { ...base.form, content: { ...base.form.content, contentTypeId: 'article' } },
        // 本体が記事の「情報」では左列が EditSlotTabs でなくなるので、一覧は別のプローブで読む
        extraSectionSlot: () => <ListProbe />
      });
      render(<EditContentShell {...asProps(props)} />);
      expect(capturedList!.items.map((i) => [i.articleId, i.loaded, i.dirty])).toEqual([
        [1, false, false],
        [11, false, false],
        [12, false, false]
      ]);
      expect(capturedList!.actions.getDrafts().map((d) => d.target)).toEqual([
        'main',
        'child',
        'child'
      ]);
    });

    it('記事でない子（差分）は下書きに入れず、記事がなければ 0 件', () => {
      const base = makeProps();
      const props = makeProps({
        form: {
          ...base.form,
          content: {
            ...base.form.content,
            childVariants: [{ id: 30, label: '差分', contentTypeId: 'manga' }]
          }
        }
      });
      render(<EditContentShell {...asProps(props)} />);
      expect(capturedList!.items).toEqual([]);
    });

    it('記事だけの変更でも「更新する」が有効になり、未保存ガードの対象になる', () => {
      render(<EditContentShell {...asProps(withArticles())} />);
      act(() => capturedList!.actions.remove(capturedList!.items[0].key));
      expect(updateButton()).not.toBeDisabled();
      expect(capturedGuardDirty).toBe(true);
    });

    it('送信中は未保存ガードが遷移を止めない（保存成功後の navigate）', () => {
      const { rerender } = render(<EditContentShell {...asProps(withArticles())} />);
      act(() => capturedList!.actions.remove(capturedList!.items[0].key));
      expect(capturedGuardDirty).toBe(true);
      rerender(<EditContentShell {...asProps(withArticles(true))} />);
      expect(capturedGuardDirty).toBe(false);
    });

    it('記事の検証で落ちたら確認を開かず、setError に出す', () => {
      const props = withArticles();
      render(<EditContentShell {...asProps(props)} />);
      act(() => {
        const key = capturedList!.actions.add();
        capturedList!.actions.edit(key, { title: '題だけ' });
      });
      act(() => updateButton().click());
      expect(props.page.handleOpenConfirm).not.toHaveBeenCalled();
      expect(props.form.setError).toHaveBeenCalledWith('記事「題だけ」: 本文を入力してください');
    });

    it('検証が通れば作品側の確認へ進む', () => {
      const props = withArticles();
      render(<EditContentShell {...asProps(props)} />);
      act(() => capturedList!.actions.remove(capturedList!.items[0].key));
      act(() => updateButton().click());
      expect(props.page.handleOpenConfirm).toHaveBeenCalledTimes(1);
    });

    it('別の作品へ移ったら下書きの state は作り直される', () => {
      const first = withArticles();
      const { rerender } = render(<EditContentShell {...asProps(first)} />);
      act(() => capturedList!.actions.remove(capturedList!.items[0].key));
      const next = makeProps({
        form: { ...first.form, content: { ...first.form.content, id: 2, childVariants: [] } }
      });
      rerender(<EditContentShell {...asProps(next)} />);
      expect(capturedList!.items).toEqual([]);
    });

    it('page.setBeforeEnqueue へ 1 度だけ登録し、外すと null にする', () => {
      const setBeforeEnqueue = vi.fn();
      const base = withArticles();
      const props = { ...base, page: { ...base.page, setBeforeEnqueue } };
      const { rerender, unmount } = render(<EditContentShell {...asProps(props)} />);
      rerender(<EditContentShell {...asProps(props)} />);
      expect(setBeforeEnqueue).toHaveBeenCalledTimes(1);
      unmount();
      expect(setBeforeEnqueue).toHaveBeenLastCalledWith(null);
    });
  });

  describe('本体が記事（案 B-a）', () => {
    const asProps = (p: ReturnType<typeof makeProps>) =>
      p as unknown as Parameters<typeof EditContentShell>[0];
    const articleProps = () => {
      const base = makeProps();
      return makeProps({
        form: {
          ...base.form,
          content: {
            ...base.form.content,
            contentTypeId: 'article',
            files: [{ fileIndex: 0, fileName: 'article.md', length: null, fileSize: 2048 }],
            childVariants: []
          }
        }
      });
    };

    beforeEach(() => {
      mockGetArticleBody.mockReset().mockResolvedValue('保存済みの本文');
    });

    it('「情報 / 本文」を出し、既定は情報。左は保存済みの .md の行（大きさ）', async () => {
      render(<EditContentShell {...asProps(articleProps())} />);
      expect(await screen.findByRole('tab', { name: '情報' })).toHaveAttribute(
        'aria-selected',
        'true'
      );
      expect(screen.getByText('article.md')).toBeInTheDocument();
      expect(screen.getByText('2.0 KB')).toBeInTheDocument();
      expect(screen.getByText('BasicInfoSection')).toBeInTheDocument();
    });

    it('「本文」を開くと本文を 1 回読み込んで出す（元 URL なし）。「情報で編集」で戻る', async () => {
      render(<EditContentShell {...asProps(articleProps())} />);
      await userEvent.click(await screen.findByRole('tab', { name: '本文' }));
      expect(await screen.findByDisplayValue('保存済みの本文')).toBeInTheDocument();
      expect(mockGetArticleBody).toHaveBeenCalledTimes(1);
      expect(screen.queryByLabelText('元 URL')).toBeNull();
      await userEvent.click(screen.getByRole('button', { name: '情報で編集' }));
      expect(screen.getByRole('tab', { name: '情報' })).toHaveAttribute('aria-selected', 'true');
    });

    it('本文を空にしても検証では止まらず、作品側の確認へ進む（サーバーが 400 にする）', async () => {
      const props = articleProps();
      render(<EditContentShell {...asProps(props)} />);
      await userEvent.click(await screen.findByRole('tab', { name: '本文' }));
      fireEvent.change(await screen.findByDisplayValue('保存済みの本文'), {
        target: { value: '' }
      });
      act(() => screen.getByRole('button', { name: '更新する' }).click());
      expect(props.page.handleOpenConfirm).toHaveBeenCalledTimes(1);
    });

    it('本体が記事でなければセグメントは出さない', () => {
      render(<EditContentShell {...asProps(makeProps())} />);
      expect(screen.queryByRole('tab', { name: '情報' })).toBeNull();
    });
  });

  describe('記事タブ', () => {
    const asProps = (p: ReturnType<typeof makeProps>) =>
      p as unknown as Parameters<typeof EditContentShell>[0];
    const savedFile = { fileIndex: 0, fileName: 'a.cbz', length: 3, fileSize: 1 };
    /** 保存済みのファイル（本体 3 ページ・差分 2 ページ）と記事 2 件を持つ作品 */
    const build = (over: Record<string, unknown> = {}) => {
      const base = makeProps();
      const variant = {
        ...mainSlot,
        id: 'v1',
        kind: 'existing-variant' as const,
        contentId: 9,
        label: '差分',
        files: [savedFile]
      };
      return makeProps({
        form: {
          ...base.form,
          content: {
            ...base.form.content,
            totalPages: 3,
            files: [savedFile],
            variantGroup: [],
            childVariants: [
              { id: 11, label: '紹介文', contentTypeId: 'article' },
              { id: 12, label: null, contentTypeId: 'article' }
            ]
          }
        },
        slots: makeSlots({
          existingSlots: [{ ...mainSlot, files: [savedFile] }, variant],
          allNewFileSlots: [
            {
              id: 'main',
              type: 'main',
              files: [new File(['x'], 'n.png')],
              label: '',
              contentTypeId: ''
            }
          ]
        }),
        extraSectionSlot: () => <input data-testid='extra' />,
        ...over
      });
    };
    const open = () => act(() => capturedTab!.onSelect());
    const body = () => screen.getByRole('textbox', { name: '本文' });

    beforeEach(() => {
      mockGetArticleBody.mockReset().mockImplementation(async (id: number) => `本文${id}`);
      mockGetPageMetas.mockReset().mockResolvedValue({ metas: [] });
      mockGetContent.mockReset().mockImplementation(async (id: number) =>
        // 記事の子はメタ（label）を返し、それ以外は差分スロットの作品（id 9）として返す
        id === 11 || id === 12
          ? {
              id,
              label: id === 11 ? '紹介文' : null,
              url: null,
              releaseDate: null,
              releasedAt: null
            }
          : {
              ...makeProps().form.content,
              id: 9,
              contentTypeId: 'manga',
              totalPages: 2,
              files: [savedFile]
            }
      );
      vi.stubGlobal(
        'URL',
        Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() })
      );
    });

    it('タブを開くまでメタ取得も作品の取得もしない（閉じている間は挿入元を描かない）', async () => {
      render(<EditContentShell {...asProps(build())} />);
      await act(async () => {});
      expect(mockGetPageMetas).not.toHaveBeenCalled();
      expect(mockGetContent).not.toHaveBeenCalled();
      open();
      await waitFor(() => expect(mockGetPageMetas).toHaveBeenCalledWith(1));
    });

    it('既存フォームは外さず hidden で残り、閉じると戻る', () => {
      render(<EditContentShell {...asProps(build())} />);
      const before = screen.getByTestId('extra');
      fireEvent.change(before, { target: { value: '1200' } });
      open();
      expect(screen.getByTestId('extra')).toBe(before);
      expect(before).toHaveValue('1200');
      expect(before.closest('.hidden')).not.toBeNull();
      act(() => capturedTab!.onLeave());
      expect(before.closest('.hidden')).toBeNull();
    });

    it('フッターは未保存の印だけ（案内は出さない）で、差分スロットでも戻るボタンを出さない', async () => {
      mockGetArticleBody.mockResolvedValue('本文');
      const base = build();
      const variantSlot = { ...mainSlot, id: 'v1', kind: 'existing-variant' as const, files: [] };
      const props = { ...base, slots: { ...base.slots, selectedVariantFileSlot: variantSlot } };
      render(
        <EditContentShell {...(props as unknown as Parameters<typeof EditContentShell>[0])} />
      );
      open();
      expect(screen.queryByRole('button', { name: '本体の編集に戻る' })).toBeNull();
      expect(screen.queryByText(/まとめて保存されます/)).toBeNull();
      expect(screen.queryByText('未保存の変更あり')).toBeNull();
      await waitFor(() => expect(body()).toHaveValue('本文'));
      fireEvent.change(body(), { target: { value: '編集' } });
      expect(screen.getByText('未保存の変更あり')).toBeInTheDocument();
    });

    it('タブを選ぶと 1 件ずつ取得し、別のタブへ移っても編集が残る', async () => {
      render(<EditContentShell {...asProps(build())} />);
      open();
      await waitFor(() => expect(body()).toHaveValue('本文11'));
      fireEvent.change(body(), { target: { value: '編集中' } });
      // 記事の子 12 は題が無いので variantN（タブ行の番号）
      await userEvent.click(screen.getByRole('tab', { name: 'variant3' }));
      await waitFor(() => expect(body()).toHaveValue('本文12'));
      await userEvent.click(screen.getByRole('tab', { name: '紹介文' }));
      expect(body()).toHaveValue('編集中');
      expect(mockGetArticleBody).toHaveBeenCalledTimes(2);
      expect(mockGetArticleBody).toHaveBeenCalledWith(11);
    });

    it('挿入元の区画名はタブ行と同じ（記事の子が差分より小さい id で間に入っても番号がずれない）', async () => {
      const base = build();
      const [main, variant] = base.slots.existingSlots;
      const props = build({
        slots: {
          ...base.slots,
          existingSlots: [main, { ...variant, contentId: 13, label: '' }]
        }
      });
      render(<EditContentShell {...asProps(props)} />);
      const row = screen.getAllByRole('tablist')[0];
      // 記事 11 = 紹介文、記事 12 = variant2、差分 13 = variant3
      expect(
        within(row)
          .getAllByRole('tab')
          .map((t) => t.textContent)
      ).toEqual(['main', '紹介文', 'variant2', 'variant3']);
      open();
      const insertSource = screen.getByText('挿入元').parentElement!;
      const chips = within(insertSource).getAllByRole('tab');
      expect(chips.map((c) => c.textContent)).toEqual([
        expect.stringMatching(/^main/),
        expect.stringMatching(/^main · 追加するファイル/),
        expect.stringMatching(/^variant3/)
      ]);
    });

    it('全幅のタブ行に、本体・保存済みの差分・記事の子が id 昇順で並び、番号は記事の子も数える', () => {
      render(<EditContentShell {...asProps(build())} />);
      const row = screen.getAllByRole('tablist')[0];
      expect(
        within(row)
          .getAllByRole('tab')
          .map((t) => t.textContent)
      ).toEqual([
        'main',
        '差分',
        '紹介文',
        // 記事の子 12 は題が無いので variantN。保存済み 3 件目 = variant3
        'variant3'
      ]);
    });

    it('?article=<id> で記事タブが開き、全幅のタブ行でもその記事が選択される', async () => {
      mockSearchParams = new URLSearchParams('article=11');
      render(<EditContentShell {...asProps(build())} />);
      const row = screen.getAllByRole('tablist')[0];
      await waitFor(() =>
        expect(within(row).getByRole('tab', { name: '紹介文' })).toHaveAttribute(
          'aria-selected',
          'true'
        )
      );
      expect(within(row).getByRole('tab', { name: 'main' })).toHaveAttribute(
        'aria-selected',
        'false'
      );
    });

    it('?article=new で新しい記事のタブが増えて選択される', async () => {
      mockSearchParams = new URLSearchParams('article=new');
      render(<EditContentShell {...asProps(build())} />);
      const row = screen.getAllByRole('tablist')[0];
      await waitFor(() => expect(within(row).getAllByRole('tab')).toHaveLength(5));
      expect(within(row).getAllByRole('tab')[4]).toHaveAttribute('aria-selected', 'true');
    });

    it('本体のタブのメニューに削除は無く、保存済みの差分の「このタブを削除」は削除予約になる', async () => {
      const props = build();
      const { unmount } = render(<EditContentShell {...asProps(props)} />);
      await userEvent.click(screen.getByRole('button', { name: 'タブのメニュー' }));
      expect(await screen.findByRole('menuitem', { name: 'ラベルを編集' })).toBeInTheDocument();
      expect(screen.queryByRole('menuitem', { name: 'このタブを削除' })).toBeNull();
      unmount();

      // 選択中のタブにだけメニューが出るので、差分のタブを選択した状態で描き直す
      const selected = {
        ...props,
        slots: { ...props.slots, selectedSlotId: props.slots.existingSlots[1].id }
      };
      render(<EditContentShell {...asProps(selected)} />);
      await userEvent.click(screen.getByRole('button', { name: 'タブのメニュー' }));
      await userEvent.click(await screen.findByRole('menuitem', { name: 'このタブを削除' }));
      expect(props.slots.markForDeletion).toHaveBeenCalledWith(9);
    });

    describe('「本体にする」', () => {
      const promoteProps = (changed = false) => {
        const base = build();
        return {
          ...base,
          diff: { ...base.diff, hasAnyChanges: changed },
          slots: { ...base.slots, selectedSlotId: 'v1' }
        };
      };
      const openDialog = async () => {
        await userEvent.click(screen.getByRole('button', { name: 'タブのメニュー' }));
        await userEvent.click(await screen.findByRole('menuitem', { name: /本体にする/ }));
      };

      beforeEach(() => {
        mockPromote.mockReset();
        mockNavigate.mockReset();
      });

      it('メニュー → ダイアログを開いても body の pointer-events が none にならず、押して入れ替えられ、新本体の編集ページへ置き換えで遷移する', async () => {
        mockPromote.mockResolvedValue({
          mainId: 9,
          previousMainId: 1,
          rewrittenArticles: 1,
          failedArticleIds: []
        });
        render(<EditContentShell {...asProps(promoteProps())} />);
        await openDialog();
        expect(await screen.findByText('「差分」を本体にしますか？')).toBeInTheDocument();
        // ダイアログ中は Radix が body を none にする（中身は auto）。押せること自体と、閉じた後の復元を確かめる
        await userEvent.click(screen.getByRole('button', { name: '本体にする' }));
        expect(mockPromote).toHaveBeenCalledWith(9);
        await waitFor(() =>
          expect(mockNavigate).toHaveBeenCalledWith('/contents/9/edit/purchase', { replace: true })
        );
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        expect(document.body.style.pointerEvents).not.toBe('none');
      });

      it('キャンセルで閉じた後もタブのメニューが押せる', async () => {
        render(<EditContentShell {...asProps(promoteProps())} />);
        await openDialog();
        await userEvent.click(await screen.findByRole('button', { name: 'キャンセル' }));
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        expect(document.body.style.pointerEvents).not.toBe('none');
        await userEvent.click(screen.getByRole('button', { name: 'タブのメニュー' }));
        expect(await screen.findByRole('menuitem', { name: /本体にする/ })).toBeInTheDocument();
        expect(mockPromote).not.toHaveBeenCalled();
      });

      it('未保存の変更があれば無効になり、「保存してから入れ替えてください」と出てダイアログは開かない', async () => {
        render(<EditContentShell {...asProps(promoteProps(true))} />);
        await userEvent.click(screen.getByRole('button', { name: 'タブのメニュー' }));
        const item = await screen.findByRole('menuitem', { name: /本体にする/ });
        expect(item).toHaveAttribute('aria-disabled', 'true');
        expect(item).toHaveTextContent('保存してから入れ替えてください');
        await userEvent.click(item);
        expect(screen.queryByText('「差分」を本体にしますか？')).toBeNull();
      });

      it('本文の張り替えに失敗した記事があれば警告を出し、閉じるまで遷移しない', async () => {
        mockPromote.mockResolvedValue({
          mainId: 9,
          previousMainId: 1,
          rewrittenArticles: 0,
          failedArticleIds: [11]
        });
        render(<EditContentShell {...asProps(promoteProps())} />);
        await openDialog();
        await userEvent.click(await screen.findByRole('button', { name: '本体にする' }));
        expect(await screen.findByRole('status')).toHaveTextContent(
          '記事 1 件の本文の参照を張り替えられませんでした'
        );
        expect(mockNavigate).not.toHaveBeenCalled();
        await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
        expect(mockNavigate).toHaveBeenCalledWith('/contents/9/edit/purchase', { replace: true });
      });

      it('失敗（409 など）はダイアログに出て、遷移しない', async () => {
        mockPromote.mockRejectedValue(new Error('実体の貸し借りがある作品は入れ替えられません'));
        render(<EditContentShell {...asProps(promoteProps())} />);
        await openDialog();
        await userEvent.click(await screen.findByRole('button', { name: '本体にする' }));
        expect(await screen.findByRole('alert')).toHaveTextContent(
          '実体の貸し借りがある作品は入れ替えられません'
        );
        expect(mockNavigate).not.toHaveBeenCalled();
      });

      it('記事の子のタブからも本体にできる（対象は記事の作品 id）', async () => {
        mockPromote.mockResolvedValue({
          mainId: 11,
          previousMainId: 1,
          rewrittenArticles: 1,
          failedArticleIds: []
        });
        render(<EditContentShell {...asProps(promoteProps())} />);
        await userEvent.click(screen.getByRole('tab', { name: /紹介文/ }));
        await openDialog();
        await userEvent.click(await screen.findByRole('button', { name: '本体にする' }));
        expect(mockPromote).toHaveBeenCalledWith(11);
      });
    });

    it('削除予約した保存済みの差分はタブに残り、「削除を取り消す」で restoreVariant、番号は変わらない', async () => {
      const base = build();
      const marked = { ...base.slots.existingSlots[1], markedForDeletion: true };
      const props = {
        ...base,
        slots: { ...base.slots, existingSlots: [base.slots.existingSlots[0], marked] }
      };
      render(<EditContentShell {...asProps(props)} />);
      const row = screen.getAllByRole('tablist')[0];
      const labels = within(row)
        .getAllByRole('tab')
        .map((t) => t.textContent);
      expect(labels).toEqual(['main', '差分', '紹介文', 'variant3']);
      expect(within(row).getByRole('tab', { name: '差分' })).toBeDisabled();
      await userEvent.click(within(row).getByRole('button', { name: '削除を取り消す' }));
      expect(props.slots.restoreVariant).toHaveBeenCalledWith(9);
    });

    it('既存記事の削除は予約になり（取り消し線）、確認モーダルの差分に出る', async () => {
      mockGetArticleBody.mockResolvedValue('本文');
      const base = build();
      const props = { ...base, page: { ...base.page, isConfirmOpen: true } };
      render(<EditContentShell {...asProps(props)} />);
      open();
      // 削除はタブ行の選択中のタブの「⋯ → このタブを削除」が担う
      await userEvent.click(screen.getByRole('tab', { name: /紹介文/ }));
      await userEvent.click(screen.getByRole('button', { name: 'タブのメニュー' }));
      await userEvent.click(await screen.findByRole('menuitem', { name: 'このタブを削除' }));
      expect(
        screen.getByRole('tab', { name: /紹介文/ }).querySelector('.line-through')
      ).not.toBeNull();
      expect(screen.getByText('この記事は保存すると削除されます')).toBeInTheDocument();
      act(() => screen.getByRole('button', { name: '更新する' }).click());
      expect(capturedConfirmDiff?.articleChanges?.removed).toEqual(['紹介文']);
    });

    it('保存済みのページは ta:page/N、差分は ta:content/<id>/page/N、足すファイルは ta:pending で挿せる', async () => {
      mockGetArticleBody.mockResolvedValue('');
      render(<EditContentShell {...asProps(build())} />);
      open();
      await waitFor(() => expect(body()).toHaveValue(''));
      await userEvent.click(await screen.findByRole('button', { name: 'ページ2' }));
      expect(body()).toHaveValue('![ページ2](ta:page/2)');
      // 挿入元のタブ（SP の上部タブ列にも同名の「差分」がある）
      const insertSource = screen.getByText('挿入元').parentElement!;
      await userEvent.click(await within(insertSource).findByRole('tab', { name: /^差分/ }));
      await userEvent.click(await screen.findByRole('button', { name: 'ページ1' }));
      expect((body() as HTMLTextAreaElement).value).toContain('![ページ1](ta:content/9/page/1)');
      await userEvent.click(
        within(insertSource).getByRole('tab', { name: /^main · 追加するファイル/ })
      );
      await userEvent.click(await screen.findByRole('button', { name: 'n.png' }));
      expect((body() as HTMLTextAreaElement).value).toContain('![n.png](ta:pending/main/f/n.png)');
    });

    it('記事の検証で落ちたら確認を開かず、記事タブを開いて該当の下書きを選ぶ', async () => {
      const props = build();
      render(<EditContentShell {...asProps(props)} />);
      act(() => {
        const key = capturedList!.actions.add();
        capturedList!.actions.edit(key, { title: '題だけ' });
      });
      act(() => screen.getByRole('button', { name: '更新する' }).click());
      expect(props.page.handleOpenConfirm).not.toHaveBeenCalled();
      expect(props.form.setError).toHaveBeenCalledWith('記事「題だけ」: 本文を入力してください');
      expect(screen.getByRole('textbox', { name: '本文' })).toBeInTheDocument();
    });

    it('作品側の検証で落ちたら記事タブを閉じてから rAF 2 回でスクロールする', () => {
      const raf = vi
        .spyOn(window, 'requestAnimationFrame')
        .mockImplementation((cb: FrameRequestCallback) => (cb(0), 0));
      const base = build();
      const props = {
        ...base,
        page: { ...base.page, handleOpenConfirm: vi.fn((onScroll: () => void) => onScroll()) }
      };
      render(<EditContentShell {...asProps(props)} />);
      act(() => capturedList!.actions.remove(capturedList!.items[0].key));
      open();
      act(() => screen.getByRole('button', { name: '更新する' }).click());
      expect(raf).toHaveBeenCalledTimes(2);
      expect(props.scrollToFirstError).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('extra').closest('.hidden')).toBeNull();
      raf.mockRestore();
    });

    it('見出しも dirty も変わらない打鍵ではスロットのタブも Shell 内側も再レンダーされない', async () => {
      render(<EditContentShell {...asProps(build())} />);
      open();
      act(() => {
        const key = capturedList!.actions.add();
        capturedList!.actions.edit(key, { body: 'あ'.repeat(45) });
      });
      slotTabsRenders.mockClear();
      fireEvent.change(await screen.findByRole('textbox', { name: '本文' }), {
        target: { value: 'あ'.repeat(46) }
      });
      expect(slotTabsRenders).not.toHaveBeenCalled();
    });

    describe('SP のタブ行とファイルボタン', () => {
      beforeEach(() => {
        mockNarrow = true;
      });
      afterEach(() => {
        mockNarrow = false;
      });

      it('狭い幅でもタブ行が出て（narrow）、旧来の「スロットと記事」の列は無い', () => {
        render(<EditContentShell {...asProps(build())} />);
        const row = screen.getAllByRole('tablist')[0];
        expect(row).toHaveClass('flex-nowrap', 'overflow-x-auto');
        expect(screen.queryByRole('tablist', { name: 'スロットと記事' })).toBeNull();
        expect(within(row).getByRole('tab', { name: '差分' })).toBeInTheDocument();
      });

      it('タブを押すとスロットを選択して記事タブを閉じる', async () => {
        const props = build();
        render(<EditContentShell {...asProps(props)} />);
        open();
        expect(await screen.findByRole('textbox', { name: '本文' })).toBeInTheDocument();
        act(() =>
          within(screen.getAllByRole('tablist')[0]).getByRole('tab', { name: '差分' }).click()
        );
        expect(props.slots.setSelectedSlotId).toHaveBeenCalledWith('v1');
        expect(screen.queryByRole('textbox', { name: '本文' })).toBeNull();
      });

      it('PC 幅では「ファイル」を出さない', () => {
        mockNarrow = false;
        render(<EditContentShell {...asProps(build())} />);
        expect(screen.queryByRole('button', { name: 'ファイル' })).toBeNull();
      });

      it('タブ行の右端には取り込みを出さず、「ファイル」のシートの見出しの行にある', async () => {
        render(<EditContentShell {...asProps(build())} />);
        expect(screen.queryByRole('button', { name: /採録から取り込む/ })).toBeNull();
        await userEvent.click(screen.getByRole('button', { name: 'ファイル' }));
        const sheet = screen.getByTestId('bottom-sheet');
        expect(within(sheet).getByText('EditSlotTabs')).toBeInTheDocument();
        expect(within(sheet).getByRole('button', { name: /採録から取り込む/ })).toBeInTheDocument();
      });

      it('記事のタブでは「ファイル」が挿入元のシートを開く', async () => {
        render(<EditContentShell {...asProps(build())} />);
        open();
        await userEvent.click(screen.getByRole('button', { name: 'ファイル' }));
        expect(screen.getByRole('heading', { name: '画像・ファイルを挿入' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /採録から取り込む/ })).toBeNull();
      });
    });

    it('採録の参照は編集ページでは「採録に無い」と断定せず中立（neutralMissing）に言う', async () => {
      render(<EditContentShell {...asProps(build())} />);
      act(() => {
        const key = capturedList!.actions.add();
        capturedList!.actions.edit(key, { body: '![](ta:images/1)' });
      });
      open();
      expect(await screen.findByText('採録のファイル')).toBeInTheDocument();
      expect(screen.queryByText('採録に無いファイル')).toBeNull();
    });
  });
});
