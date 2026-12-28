import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';

vi.mock('../../services/api', () => ({
  api: {
    getCollectedResolved: vi.fn(),
    getCollectedList: vi.fn(),
    rememberRoleAliases: vi.fn(),
    rememberTermAliases: vi.fn(),
    attachCollected: vi.fn(),
    createPriceRecord: vi.fn()
  }
}));

import { api } from '../../services/api';
import type { EditShellFormLike } from '../../components/edit-content/EditContentShellTypes';
import type { ArticleDraft } from '../../utils/articleDrafts/articleDraftSummary';
import { makeCollectedResolved } from '../../test-utils/makeCollectedResolved';
import { useEditCollectedWiring } from './useEditCollectedWiring';

const mockResolved = vi.mocked(api.getCollectedResolved);
const mockAttach = vi.mocked(api.attachCollected);
const mockCreatePriceRecord = vi.mocked(api.createPriceRecord);

const RESOLVED = makeCollectedResolved({
  collected: {
    id: 12,
    platformId: 3,
    platform: 'サイトA',
    externalId: 'RJ01',
    url: 'https://example.test/item/RJ01',
    payload: {
      title: '魔女の旅',
      creators: [],
      tagNames: [],
      price: 1200,
      currency: 'JPY'
    }
  }
});

function wrapper({ children }: { children: ReactNode }) {
  return <MemoryRouter initialEntries={['/contents/1/edit?collected=12']}>{children}</MemoryRouter>;
}

/** EditShellFormLike の最小フィクスチャ。使わないフィールドはテストごとの cast で補う */
function baseForm(overrides: Partial<EditShellFormLike> = {}): EditShellFormLike {
  return {
    content: { id: 1, contentTypeId: 'manga', path: '/data/x', files: [], createdAt: '2024-01-01' },
    masterData: {
      contentTypes: [{ id: 'manga', name: '漫画' }],
      archiveTypes: [],
      archiveTypeAssignments: [],
      maturityRatings: [{ id: 'all', name: '全年齢' }],
      creatorTypes: [],
      platforms: [{ id: '3', name: 'サイトA', type: 'purchase' }],
      publishers: [],
      creators: [],
      creatorsWithId: []
    },
    title: '',
    setTitle: vi.fn(),
    contentTypeId: 'manga',
    setContentTypeId: vi.fn(),
    maturityRatingId: '',
    setMaturityRatingId: vi.fn(),
    platformId: 3,
    setPlatformId: vi.fn(),
    releaseDate: '',
    setReleaseDate: vi.fn(),
    externalId: 'OLD',
    setExternalId: vi.fn(),
    url: '',
    setUrl: vi.fn(),
    score: null,
    setScore: vi.fn(),
    error: null,
    setError: vi.fn(),
    isSubmitting: false,
    formErrors: {},
    setFormErrors: vi.fn(),
    modifiedFields: new Set(),
    resetField: vi.fn(),
    creatorsModified: false,
    tagsModified: false,
    resetCreatorsToInitial: vi.fn(),
    resetTagsToInitial: vi.fn(),
    creators: [],
    newCreatorName: '',
    setNewCreatorName: vi.fn(),
    newCreatorRole: '',
    setNewCreatorRole: vi.fn(),
    addCreatorByName: vi.fn(),
    addCreatorPerson: vi.fn(),
    removeCreator: vi.fn(),
    tags: [],
    tagInput: '',
    setTagInput: vi.fn(),
    tagSuggestions: [],
    selectedTagCategoryId: null,
    setSelectedTagCategoryId: vi.fn(),
    handleTagKeyDown: vi.fn(),
    handleTagSuggestionClick: vi.fn(),
    removeTag: vi.fn(),
    allTags: [],
    tagCategories: [],
    ...overrides
  } as EditShellFormLike;
}

function basePage() {
  return { thumbnailPreview: '', setThumbnail: vi.fn(), setAfterSave: vi.fn() };
}

beforeEach(() => {
  mockResolved.mockReset();
  mockAttach.mockReset();
  mockCreatePriceRecord.mockReset();
  mockResolved.mockResolvedValue(RESOLVED);
  mockAttach.mockResolvedValue({
    contentId: 1,
    platformId: 3,
    externalId: 'RJ01',
    urlFilled: true,
    purchase: 'none' as const
  });
  mockCreatePriceRecord.mockResolvedValue({ id: 'p1' } as never);
});

describe('useEditCollectedWiring - 定価の副作用ルーティング（F5）', () => {
  it('purchase プラットフォームでは定価レーンを取り込め、保存後の副作用（setAfterSave 経由）で PriceRecord を作る', async () => {
    const page = basePage();
    const { result } = renderHook(
      () =>
        useEditCollectedWiring({
          form: baseForm(),
          page,
          platformTypeFilter: 'purchase',
          compatibleContentTypes: [],
          releaseDateLabel: '発売日',
          onCollectedDrafts: vi.fn()
        }),
      { wrapper }
    );

    await waitFor(() =>
      expect(result.current.dialogProps.metadata?.listPrice).toEqual({
        price: 1200,
        currency: 'JPY'
      })
    );

    act(() => {
      result.current.dialogProps.onConfirm(
        { listPrice: { price: 1200, currency: 'JPY' } },
        { rememberAliases: true, aliasChanges: [], termAliasChanges: [] }
      );
    });

    await waitFor(() => expect(page.setAfterSave).toHaveBeenCalled());
    const afterSave = page.setAfterSave.mock.calls.at(-1)?.[0] as (id: number) => Promise<unknown>;
    await afterSave(1);

    expect(mockCreatePriceRecord).toHaveBeenCalledWith(1, {
      priceType: 'list',
      price: 1200,
      currency: 'JPY'
    });
  });

  it('subscription / socialMedia プラットフォームでは定価レーンを取り込まない', async () => {
    const { result } = renderHook(
      () =>
        useEditCollectedWiring({
          form: baseForm(),
          page: basePage(),
          platformTypeFilter: 'subscription',
          compatibleContentTypes: [],
          releaseDateLabel: '公開日',
          onCollectedDrafts: vi.fn()
        }),
      { wrapper }
    );

    await waitFor(() => expect(result.current.dialogProps.metadata).not.toBeNull());
    expect(result.current.dialogProps.metadata).not.toHaveProperty('listPrice');
  });
});

describe('useEditCollectedWiring - 日付欄の呼び名', () => {
  // 呼び名の計算自体は releaseDateLabelOf（server/helpers）の責務。ここでは Shell から渡された
  // 文字列がダイアログの props までそのまま届くことだけを確認する
  it('呼び出し側（EditContentShell）が渡した呼び名をそのまま dialogProps へ渡す', async () => {
    const { result } = renderHook(
      () =>
        useEditCollectedWiring({
          form: baseForm(),
          page: basePage(),
          platformTypeFilter: 'social_media',
          compatibleContentTypes: [],
          releaseDateLabel: '投稿日',
          onCollectedDrafts: vi.fn()
        }),
      { wrapper }
    );

    await waitFor(() => expect(result.current.dialogProps.metadata).not.toBeNull());
    expect(result.current.dialogProps.releaseDateLabel).toBe('投稿日');
  });
});

describe('useEditCollectedWiring - 作品形式の変更可否', () => {
  it('アップロード済み（path あり）で候補が1つ以下なら作品形式の行を出さない設定を渡す', async () => {
    const { result } = renderHook(
      () =>
        useEditCollectedWiring({
          form: baseForm(),
          page: basePage(),
          platformTypeFilter: 'purchase',
          compatibleContentTypes: [{ id: 'manga', name: '漫画' }],
          releaseDateLabel: '発売日',
          onCollectedDrafts: vi.fn()
        }),
      { wrapper }
    );

    await waitFor(() => expect(result.current.dialogProps.metadata).not.toBeNull());
    expect(result.current.dialogProps.canChangeContentType).toBe(false);
  });

  it('候補が2件以上なら変更できる', async () => {
    const { result } = renderHook(
      () =>
        useEditCollectedWiring({
          form: baseForm(),
          page: basePage(),
          platformTypeFilter: 'purchase',
          compatibleContentTypes: [
            { id: 'manga', name: '漫画' },
            { id: 'cg', name: 'CG' }
          ],
          releaseDateLabel: '発売日',
          onCollectedDrafts: vi.fn()
        }),
      { wrapper }
    );

    await waitFor(() => expect(result.current.dialogProps.metadata).not.toBeNull());
    expect(result.current.dialogProps.canChangeContentType).toBe(true);
  });

  it('未アップロード（path なし）なら候補数に関係なく変更できる', async () => {
    const { result } = renderHook(
      () =>
        useEditCollectedWiring({
          form: baseForm({
            content: {
              id: 1,
              contentTypeId: 'manga',
              path: null,
              files: [],
              createdAt: '2024-01-01'
            }
          }),
          page: basePage(),
          platformTypeFilter: 'purchase',
          compatibleContentTypes: [{ id: 'manga', name: '漫画' }],
          releaseDateLabel: '発売日',
          onCollectedDrafts: vi.fn()
        }),
      { wrapper }
    );

    await waitFor(() => expect(result.current.dialogProps.metadata).not.toBeNull());
    expect(result.current.dialogProps.canChangeContentType).toBe(true);
  });
});

describe('useEditCollectedWiring - 本体が記事の作品', () => {
  const draftsFor = async (contentTypeId: string) => {
    mockResolved.mockResolvedValue({ ...RESOLVED, articleBody: '本文' });
    const onCollectedDrafts = vi.fn();
    const base = baseForm();
    const { result } = renderHook(
      () =>
        useEditCollectedWiring({
          form: baseForm({ content: { ...base.content, contentTypeId } }),
          page: basePage(),
          platformTypeFilter: 'purchase',
          compatibleContentTypes: [],
          releaseDateLabel: '発売日',
          onCollectedDrafts
        }),
      { wrapper }
    );
    await waitFor(() => expect(result.current.dialogProps.metadata?.articleBody).toBe('本文'));
    act(() => {
      result.current.dialogProps.onConfirm(
        { articleBody: '本文' },
        { rememberAliases: false, aliasChanges: [], termAliasChanges: [] }
      );
    });
    return onCollectedDrafts.mock.calls.at(-1)?.[0] as ArticleDraft[];
  };

  it('本体が記事なら採録の本文は本体の下書き（collectedId 付き）へ入れる', async () => {
    const [d] = await draftsFor('article');
    expect(d).toMatchObject({ target: 'main', origin: 'collectedPost', collectedId: 12 });
  });

  it('本体が記事でなければ今までどおり子の下書き', async () => {
    const [d] = await draftsFor('manga');
    expect(d).toMatchObject({ target: 'child', collectedId: 12 });
  });
});

describe('useEditCollectedWiring - 記事本文の既定', () => {
  const selectionOf = async (hasCollectedArticle: boolean) => {
    mockResolved.mockResolvedValue({
      ...RESOLVED,
      articleBody: '本文',
      hasCollectedArticle
    });
    const { result } = renderHook(
      () =>
        useEditCollectedWiring({
          form: baseForm(),
          page: basePage(),
          platformTypeFilter: 'purchase',
          compatibleContentTypes: [],
          releaseDateLabel: '発売日',
          onCollectedDrafts: vi.fn()
        }),
      { wrapper }
    );
    await waitFor(() => expect(result.current.dialogProps.metadata?.articleBody).toBe('本文'));
    return result.current.dialogProps.current;
  };

  it('同じ採録の記事が既にあれば current.hasCollectedArticle が true（既定 OFF の根拠）', async () => {
    expect((await selectionOf(true)).hasCollectedArticle).toBe(true);
  });

  it('まだ無ければ false', async () => {
    expect((await selectionOf(false)).hasCollectedArticle).toBe(false);
  });
});
