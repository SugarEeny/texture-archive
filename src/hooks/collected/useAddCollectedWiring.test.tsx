import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode, SetStateAction } from 'react';

vi.mock('../../services/api', () => ({
  api: {
    getCollectedResolved: vi.fn(),
    getCollectedList: vi.fn(),
    getCollectedFiles: vi.fn(),
    rememberRoleAliases: vi.fn(),
    rememberTermAliases: vi.fn(),
    attachCollected: vi.fn(),
    createPriceRecord: vi.fn()
  }
}));

vi.mock('../../services/uploadSettingsApi', () => ({
  getUploadSettings: vi.fn(),
  putUploadSettings: vi.fn()
}));

import { api } from '../../services/api';
import { getUploadSettings, type UploadsSettings } from '../../services/uploadSettingsApi';
import type { AddShellFormLike } from '../../components/add-content/AddContentShellTypes';
import type { FileSlot } from '../../utils/fileUtils';
import type { CollectedFilesDetail } from '../../../server/helpers/inbox/collectedDtoTypes';
import { makeCollectedResolved } from '../../test-utils/makeCollectedResolved';
import type { ArticleDraft } from '../../utils/articleDrafts/articleDraftSummary';
import { slotHasContent } from '../../utils/fileSlotContent';
import { runAddValidation } from '../addForm/runAddValidation';
import { useAddCollectedWiring } from './useAddCollectedWiring';

const mockResolved = vi.mocked(api.getCollectedResolved);
const mockFiles = vi.mocked(api.getCollectedFiles);
const mockSettings = vi.mocked(getUploadSettings);
const mockAttach = vi.mocked(api.attachCollected);
const mockCreatePriceRecord = vi.mocked(api.createPriceRecord);

// 追加ページでは context.fileSets が fileSetGroups から組まれる（images の 5 と audio の 6、どちらも未取り込みの完了）
const RESOLVED = makeCollectedResolved({
  collected: {
    id: 12,
    platformId: 3,
    platform: 'サイトA',
    externalId: 'RJ01',
    url: 'https://example.test/item/RJ01',
    payload: { title: '魔女の旅', creators: [], tagNames: [] },
    fileSetGroups: [
      {
        kind: 'images',
        complete: {
          setId: 5,
          kind: 'images',
          fileCount: 3,
          totalBytes: 300,
          completedAt: '2026-01-02T00:00:00.000Z',
          imported: null
        },
        pending: null
      },
      {
        kind: 'audio',
        complete: {
          setId: 6,
          kind: 'audio',
          fileCount: 2,
          totalBytes: 900,
          completedAt: '2026-01-02T00:00:00.000Z',
          imported: null
        },
        pending: null
      },
      {
        kind: 'other',
        complete: {
          setId: 9,
          kind: 'other',
          fileCount: 1,
          totalBytes: 50,
          completedAt: '2026-01-02T00:00:00.000Z',
          imported: null
        },
        pending: null
      }
    ]
  }
});

const DEFAULT_SETTINGS: UploadsSettings = {
  maxFileBytes: 50 * 1024 ** 3,
  diskReserveBytes: 1024 ** 3,
  inboxFilesTotalBytes: 64 * 1024 ** 3,
  inboxMainKindOrder: ['images', 'video', 'audio', 'text', 'other'],
  inboxVariantContentTypes: { images: 'cg', audio: 'voice' },
  taskHistoryRetentionDays: 365
};

function wrapper({ children }: { children: ReactNode }) {
  return (
    <MemoryRouter initialEntries={['/contents/add/purchase?collected=12']}>{children}</MemoryRouter>
  );
}

function baseForm(overrides: Partial<AddShellFormLike> = {}): AddShellFormLike {
  return {
    error: null,
    setError: vi.fn(),
    isSubmitting: false,
    formErrors: {},
    title: '',
    score: null,
    contentTypeId: 'manga',
    maturityRatingId: '',
    platformId: '',
    releaseDate: '',
    externalId: '',
    setExternalId: vi.fn(),
    url: '',
    description: '',
    setDescription: vi.fn(),
    setUrl: vi.fn(),
    newTagDialog: null,
    openNewTagDialog: vi.fn(),
    closeNewTagDialog: vi.fn(),
    handleNewTagConfirm: vi.fn(),
    allTags: [],
    tagCategories: [],
    variantErrors: new Set(),
    clearVariantError: vi.fn(),
    creators: [],
    tags: [],
    masterData: {
      contentTypes: [{ id: 'manga', name: '漫画' }],
      archiveTypes: [],
      archiveTypeAssignments: [],
      maturityRatings: [{ id: 'all', name: '全年齢' }],
      creatorTypes: [],
      platforms: [{ id: '3', name: 'サイトA', type: 'purchase' }],
      creatorsWithId: []
    },
    setTitle: vi.fn(),
    setReleaseDate: vi.fn(),
    setCreators: vi.fn(),
    setTags: vi.fn(),
    setContentTypeId: vi.fn(),
    setMaturityRatingId: vi.fn(),
    setPlatformId: vi.fn(),
    ...overrides
  };
}

function mainSlotOf(overrides: Partial<FileSlot> = {}): FileSlot {
  return { id: 'main', type: 'main', files: [], label: '', contentTypeId: '', ...overrides };
}

type DetailComplete = NonNullable<CollectedFilesDetail['groups'][number]['complete']>;

function completeOf(
  kind: DetailComplete['kind'],
  setId: number,
  overrides: Partial<DetailComplete> = {}
): DetailComplete {
  const names =
    kind === 'audio'
      ? ['a.mp3', 'b.wav']
      : kind === 'other'
        ? ['x.zip']
        : ['p1.jpg', 'p2.jpg', 'p3.png'];
  return {
    setId,
    kind,
    fileCount: names.length,
    totalBytes: 300,
    completedAt: '2026-01-02T00:00:00.000Z',
    imported: null,
    files: names.map((name, index) => ({ index, name, bytes: 100 })),
    missing: [],
    ...overrides
  };
}

/** images の 5 と audio の 6 を持つ詳細（groups が kind ごとに引かれる） */
function detailOf(overrides: Partial<DetailComplete> = {}): CollectedFilesDetail {
  const images = completeOf('images', 5, overrides);
  return {
    groups: [
      { kind: 'images', complete: images, pending: null },
      { kind: 'audio', complete: completeOf('audio', 6), pending: null },
      { kind: 'other', complete: completeOf('other', 9), pending: null }
    ]
  };
}

const CONFIRM = {
  rememberAliases: false,
  aliasChanges: [],
  termAliasChanges: [],
  importPlan: { main: 5, variants: [] }
};

/** スロット配列を持つ疑似の useFileSlots。setFileSlots に渡された更新関数を順に当てる */
function slotsHarness(initial: FileSlot[] = [mainSlotOf()]) {
  let state = initial;
  const updateSlot = vi.fn();
  const setFileSlots = vi.fn((update: SetStateAction<FileSlot[]>) => {
    state = typeof update === 'function' ? update(state) : update;
  });
  return {
    updateSlot,
    setFileSlots,
    slots: () => state,
    files: { fileSlots: initial, updateSlot, setFileSlots }
  };
}

function setup(detail: CollectedFilesDetail, initial?: FileSlot[]) {
  // 1 回目はダイアログを開いたときの取得（要約と同じ内容）、2 回目以降が確定時の取得
  mockFiles.mockResolvedValueOnce(detailOf());
  mockFiles.mockResolvedValue(detail);
  const harness = slotsHarness(initial);
  const view = renderHook(
    () =>
      useAddCollectedWiring({
        form: baseForm(),
        files: harness.files,
        page: { setAfterCreate: vi.fn() },
        platformKind: 'purchase',
        releaseDateLabel: '発売日',
        onCollectedDrafts: vi.fn()
      }),
    { wrapper }
  );
  return { ...view, ...harness };
}

beforeEach(() => {
  mockResolved.mockReset();
  mockFiles.mockReset();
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
  mockSettings.mockReset();
  mockSettings.mockResolvedValue(DEFAULT_SETTINGS);
});

describe('useAddCollectedWiring - 作品ファイルの取り込み', () => {
  it('揃っていれば main スロットへ collectedFiles を載せる（files は空にする）', async () => {
    const { result, slots } = setup(detailOf());
    await waitFor(() => expect(result.current.dialogProps.metadata).not.toBeNull());

    act(() => {
      result.current.dialogProps.onConfirm({}, CONFIRM);
    });

    await waitFor(() =>
      expect(slots()[0]).toMatchObject({
        id: 'main',
        files: [],
        collectedFiles: {
          collectedId: 12,
          setId: 5,
          kind: 'images',
          fileCount: 3,
          totalBytes: 300,
          exts: ['jpg', 'png'],
          platformName: 'サイトA',
          externalId: 'RJ01'
        }
      })
    );
  });

  // images 以外（音声）の束を本体にしても、kind で引くので追加ページのメインスロットへ載る
  it('音声の束を本体にすると、その束（kind=audio）が main スロットへ載る', async () => {
    const { result, slots } = setup(detailOf());
    await waitFor(() => expect(result.current.dialogProps.metadata).not.toBeNull());

    act(() => {
      result.current.dialogProps.onConfirm(
        {},
        { ...CONFIRM, importPlan: { main: 6, variants: [] } }
      );
    });

    await waitFor(() =>
      expect(slots()[0]).toMatchObject({
        id: 'main',
        files: [],
        collectedFiles: {
          collectedId: 12,
          setId: 6,
          kind: 'audio',
          fileCount: 2,
          totalBytes: 300,
          exts: ['mp3', 'wav'],
          platformName: 'サイトA',
          externalId: 'RJ01'
        }
      })
    );
  });

  it('本体なし（main が null）なら何も載せず、確定時に getCollectedFiles を呼ばない', async () => {
    const { result, slots } = setup(detailOf());
    await waitFor(() => expect(result.current.dialogProps.metadata).not.toBeNull());

    act(() => {
      result.current.dialogProps.onConfirm(
        {},
        { ...CONFIRM, importPlan: { main: null, variants: [] } }
      );
    });

    await waitFor(() => expect(result.current.dialogProps.open).toBe(false));
    expect(mockFiles).toHaveBeenCalledTimes(1); // 開いたときの 1 回だけ
    expect(slots()[0].collectedFiles).toBeUndefined();
  });

  const VARIANTS = [
    { setId: 6, kind: 'audio' as const, contentTypeId: 'voice' },
    { setId: 9, kind: 'other' as const, contentTypeId: 'files' }
  ];
  const WITH_VARIANTS = { ...CONFIRM, importPlan: { main: 5, variants: VARIANTS } };

  it('本体 + 差分 2 つ（音声 → 音声作品、その他 → その他ファイル）がスロットに並ぶ', async () => {
    const { result, slots } = setup(detailOf());
    await waitFor(() => expect(result.current.dialogProps.metadata).not.toBeNull());

    act(() => {
      result.current.dialogProps.onConfirm({}, WITH_VARIANTS);
    });

    await waitFor(() => expect(slots()).toHaveLength(3));
    expect(mockFiles).toHaveBeenCalledTimes(2);
    expect(slots()[0].collectedFiles?.setId).toBe(5);
    expect(
      slots()
        .slice(1)
        .map((x) => [x.id, x.type, x.contentTypeId, x.collectedFiles?.kind, x.files])
    ).toEqual([
      ['variant_collected_6', 'variant', 'voice', 'audio', []],
      ['variant_collected_9', 'variant', 'files', 'other', []]
    ]);
  });

  it('1 つの束だけ setMismatch でも残りは載り、問題が 1 行出る', async () => {
    const detail = detailOf();
    detail.groups[1] = { kind: 'audio', complete: completeOf('audio', 77), pending: null };
    const { result, slots } = setup(detail);
    await waitFor(() => expect(result.current.dialogProps.metadata).not.toBeNull());

    act(() => {
      result.current.dialogProps.onConfirm({}, WITH_VARIANTS);
    });

    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(slots().map((x) => x.id)).toEqual(['main', 'variant_collected_9']);
    expect(result.current.error).toContain('新しく届いたため取り込めませんでした');
    expect(result.current.error).not.toContain(' / ');
  });

  it('当て直し（選び直して再確定）しても差分は重複しない', async () => {
    const { result, slots } = setup(detailOf());
    await waitFor(() => expect(result.current.dialogProps.metadata).not.toBeNull());

    act(() => {
      result.current.dialogProps.onConfirm({}, WITH_VARIANTS);
    });
    await waitFor(() => expect(slots()).toHaveLength(3));
    act(() => {
      result.current.dialogProps.onConfirm(
        {},
        {
          ...CONFIRM,
          importPlan: { main: 5, variants: [VARIANTS[1]] }
        }
      );
    });
    await waitFor(() => expect(mockFiles).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(slots().map((x) => x.id)).toEqual(['main', 'variant_collected_9']));
  });

  it('束が見つからなければ日本語の文言を error に載せ、スロットは変えない', async () => {
    const { result, slots } = setup({ groups: [] });
    await waitFor(() => expect(result.current.dialogProps.metadata).not.toBeNull());

    act(() => {
      result.current.dialogProps.onConfirm({}, CONFIRM);
    });

    await waitFor(() => expect(result.current.error).toBe('作品ファイルが見つかりませんでした'));
    expect(slots()[0].collectedFiles).toBeUndefined();
  });

  it('setId が一致しなければ「開き直してください」の文言', async () => {
    const { result } = setup(detailOf({ setId: 999 }));
    await waitFor(() => expect(result.current.dialogProps.metadata).not.toBeNull());

    act(() => {
      result.current.dialogProps.onConfirm({}, CONFIRM);
    });

    await waitFor(() =>
      expect(result.current.error).toBe(
        '作品ファイルが新しく届いたため取り込めませんでした。もう一度開き直してください'
      )
    );
  });

  it('既に取り込み済みなら「取り込み済みです」の文言', async () => {
    const { result } = setup(
      detailOf({ imported: { contentId: 1, at: '2026-01-01T00:00:00.000Z' } })
    );
    await waitFor(() => expect(result.current.dialogProps.metadata).not.toBeNull());

    act(() => {
      result.current.dialogProps.onConfirm({}, CONFIRM);
    });

    await waitFor(() => expect(result.current.error).toBe('この作品ファイルは取り込み済みです'));
  });

  it('欠けがあれば「一部が欠けている」の文言', async () => {
    const { result } = setup(detailOf({ missing: [1] }));
    await waitFor(() => expect(result.current.dialogProps.metadata).not.toBeNull());

    act(() => {
      result.current.dialogProps.onConfirm({}, CONFIRM);
    });

    await waitFor(() =>
      expect(result.current.error).toBe('作品ファイルの一部が欠けているため取り込めませんでした')
    );
  });

  it('取得自体が失敗しても取り込みは続き、error に文言が載る', async () => {
    mockFiles.mockRejectedValue(new Error('network'));
    const { files, setFileSlots } = slotsHarness();
    const { result } = renderHook(
      () =>
        useAddCollectedWiring({
          form: baseForm(),
          files,
          page: { setAfterCreate: vi.fn() },
          platformKind: 'purchase',
          releaseDateLabel: '発売日',
          onCollectedDrafts: vi.fn()
        }),
      { wrapper }
    );
    await waitFor(() => expect(result.current.dialogProps.metadata).not.toBeNull());

    act(() => {
      result.current.dialogProps.onConfirm({ title: '魔女の旅' }, CONFIRM);
    });

    await waitFor(() => expect(result.current.error).toBe('作品ファイルを取得できませんでした'));
    expect(setFileSlots).not.toHaveBeenCalled();
  });

  it('importPlan が無ければ getCollectedFiles を呼ばない', async () => {
    const { result } = setup(detailOf());
    await waitFor(() => expect(result.current.dialogProps.metadata).not.toBeNull());

    act(() => {
      result.current.dialogProps.onConfirm({}, { ...CONFIRM, importPlan: undefined });
    });

    // 確定処理が終わったこと自体は open が false に戻ることで検算する（error は元々 null なので
    // それだけでは「呼ばれていない」ことの証明にならない）
    await waitFor(() => expect(result.current.dialogProps.open).toBe(false));
    expect(mockFiles).toHaveBeenCalledTimes(1); // 開いたときの 1 回だけ
  });

  // 全部のチェックを外して確定し直したら、前回載せたこの採録の束（メイン・差分）だけを外す。
  // 手元のファイルのスロットと別の採録の束は触らない。詳細（getCollectedFiles）は取りに行かない
  it('何も選ばずに確定し直すと、前回載せたこの採録の束だけをスロットから外す', async () => {
    const local = {
      id: 'variant_local',
      type: 'variant' as const,
      files: [new File(['x'], 'a.png')],
      label: '',
      contentTypeId: 'cg'
    };
    const otherCollected = {
      id: 'variant_other',
      type: 'variant' as const,
      files: [],
      label: '',
      contentTypeId: 'voice',
      collectedFiles: {
        collectedId: 99,
        setId: 1,
        kind: 'audio' as const,
        fileCount: 1,
        totalBytes: 1,
        exts: [],
        platformName: 'X',
        externalId: 'Y'
      }
    };
    const { result, slots } = setup(detailOf(), [mainSlotOf(), local, otherCollected]);
    await waitFor(() => expect(result.current.dialogProps.metadata).not.toBeNull());

    act(() => {
      result.current.dialogProps.onConfirm({}, WITH_VARIANTS);
    });
    await waitFor(() => expect(slots()).toHaveLength(5));
    expect(slots()[0].collectedFiles?.setId).toBe(5);
    expect(mockFiles).toHaveBeenCalledTimes(2);

    act(() => {
      result.current.dialogProps.onConfirm({}, { ...CONFIRM, importPlan: undefined });
    });
    await waitFor(() =>
      expect(slots().map((x) => x.id)).toEqual(['main', 'variant_local', 'variant_other'])
    );
    expect(slots()[0].collectedFiles).toBeUndefined();
    expect(mockFiles).toHaveBeenCalledTimes(2);
  });
});

describe('useAddCollectedWiring - 記事本文', () => {
  it('選んだ本文は保存前の下書き（collectedPost・collectedId 付き）になり、保存後の副作用では作らない', async () => {
    mockResolved.mockResolvedValue({
      ...RESOLVED,
      articleBody: '本文 ![a](ta:images/1)',
      collected: {
        ...RESOLVED.collected,
        payload: { ...RESOLVED.collected.payload, releaseDate: '2026-03-05' }
      }
    });
    const setAfterCreate = vi.fn();
    const onCollectedDrafts = vi.fn();
    const { result } = renderHook(
      () =>
        useAddCollectedWiring({
          form: baseForm(),
          files: slotsHarness().files,
          page: { setAfterCreate },
          platformKind: 'purchase',
          releaseDateLabel: '発売日',
          onCollectedDrafts
        }),
      { wrapper }
    );
    await waitFor(() =>
      expect(result.current.dialogProps.metadata?.articleBody).toBe('本文 ![a](ta:images/1)')
    );

    act(() => {
      result.current.dialogProps.onConfirm(
        { articleBody: '本文 ![a](ta:images/1)' },
        { rememberAliases: false, aliasChanges: [], termAliasChanges: [] }
      );
    });
    const drafts = onCollectedDrafts.mock.calls.at(-1)?.[0] as ArticleDraft[];
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({ origin: 'collectedPost', collectedId: 12 });
    expect(drafts[0].form).toMatchObject({
      title: '魔女の旅',
      body: '本文 ![a](ta:images/1)',
      sourceUrl: 'https://example.test/item/RJ01'
    });

    await waitFor(() => expect(setAfterCreate).toHaveBeenCalled());
    const afterCreate = setAfterCreate.mock.calls.at(-1)?.[0] as (id: number) => Promise<unknown>;
    await afterCreate(1);
  });
});

describe('useAddCollectedWiring - 記事だけの採録（作品ファイル無し）', () => {
  function setupArticleOnly() {
    mockResolved.mockResolvedValue({ ...RESOLVED, articleBody: '本文' });
    const setAllowEmptyMain = vi.fn();
    const setAfterCreate = vi.fn();
    const view = renderHook(
      () =>
        useAddCollectedWiring({
          form: { ...baseForm(), setAllowEmptyMain },
          files: slotsHarness().files,
          page: { setAfterCreate },
          platformKind: 'purchase',
          releaseDateLabel: '発売日',
          onCollectedDrafts: vi.fn()
        }),
      { wrapper }
    );
    return { ...view, setAllowEmptyMain, setAfterCreate };
  }
  const CONFIRM_OPTS = { rememberAliases: false, aliasChanges: [], termAliasChanges: [] };

  it('記事本文を選んで適用すると必須を外し、保存後は attach だけを行う（記事は下書き）', async () => {
    const { result, setAllowEmptyMain, setAfterCreate } = setupArticleOnly();
    await waitFor(() => expect(result.current.dialogProps.metadata?.articleBody).toBe('本文'));

    act(() => {
      result.current.dialogProps.onConfirm({ articleBody: '本文' }, CONFIRM_OPTS);
    });
    expect(setAllowEmptyMain).toHaveBeenLastCalledWith(true);

    await waitFor(() => expect(setAfterCreate).toHaveBeenCalled());
    const afterCreate = setAfterCreate.mock.calls.at(-1)?.[0] as (id: number) => Promise<unknown>;
    await afterCreate(1);
    expect(mockAttach).toHaveBeenCalled();
  });

  it('作品形式が記事になる採録（既定）は、本文を本体の下書きへ入れる（子の下書きは作らない）', async () => {
    mockResolved.mockResolvedValue({
      ...RESOLVED,
      articleBody: '本文',
      collected: { ...RESOLVED.collected, fileSetGroups: [] }
    });
    const onCollectedDrafts = vi.fn();
    const setContentTypeId = vi.fn();
    const { result } = renderHook(
      () =>
        useAddCollectedWiring({
          form: { ...baseForm({ contentTypeId: '' }), setContentTypeId },
          files: slotsHarness().files,
          page: { setAfterCreate: vi.fn() },
          platformKind: 'purchase',
          releaseDateLabel: '発売日',
          onCollectedDrafts
        }),
      { wrapper }
    );
    await waitFor(() => expect(result.current.dialogProps.metadata?.articleBody).toBe('本文'));
    act(() => {
      result.current.dialogProps.onConfirm({ articleBody: '本文' }, CONFIRM_OPTS);
    });
    expect(setContentTypeId).toHaveBeenCalledWith('article');
    const drafts = onCollectedDrafts.mock.calls.at(-1)?.[0] as ArticleDraft[];
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({ target: 'main', origin: 'collectedPost', collectedId: 12 });
  });

  it('作品形式が記事にならない採録（形式を別に選んだ）は今までどおり子の下書き', async () => {
    mockResolved.mockResolvedValue({ ...RESOLVED, articleBody: '本文' });
    const onCollectedDrafts = vi.fn();
    const { result } = renderHook(
      () =>
        useAddCollectedWiring({
          form: baseForm(),
          files: slotsHarness().files,
          page: { setAfterCreate: vi.fn() },
          platformKind: 'purchase',
          releaseDateLabel: '発売日',
          onCollectedDrafts
        }),
      { wrapper }
    );
    await waitFor(() => expect(result.current.dialogProps.metadata?.articleBody).toBe('本文'));
    act(() => {
      result.current.dialogProps.onConfirm(
        { articleBody: '本文', contentTypeId: 'manga' },
        CONFIRM_OPTS
      );
    });
    const drafts = onCollectedDrafts.mock.calls.at(-1)?.[0] as ArticleDraft[];
    expect(drafts[0]).toMatchObject({ target: 'child', collectedId: 12 });
  });

  it('記事本文を外して適用し直すと必須へ戻る', async () => {
    const { result, setAllowEmptyMain } = setupArticleOnly();
    await waitFor(() => expect(result.current.dialogProps.metadata?.articleBody).toBe('本文'));

    act(() => {
      result.current.dialogProps.onConfirm({ articleBody: '本文' }, CONFIRM_OPTS);
    });
    act(() => {
      result.current.dialogProps.onConfirm({}, CONFIRM_OPTS);
    });
    expect(setAllowEmptyMain).toHaveBeenLastCalledWith(false);
  });

  it('取り込みを解除（バナーの × ）すると必須へ戻る', async () => {
    const { result, setAllowEmptyMain } = setupArticleOnly();
    await waitFor(() => expect(result.current.banner).not.toBeNull());
    act(() => {
      result.current.dialogProps.onConfirm({ articleBody: '本文' }, CONFIRM_OPTS);
    });
    act(() => result.current.banner?.onDismiss());
    expect(setAllowEmptyMain).toHaveBeenLastCalledWith(false);
  });
});

describe('useAddCollectedWiring - 設定の優先順と差分の作品形式を取り込みダイアログへ渡す', () => {
  const envOf = (view: ReturnType<typeof setup>) =>
    (view.result.current.dialogProps as { collectedFilesEnv?: unknown }).collectedFilesEnv;

  it('読み込み前は既定値で、読み込めたら設定の値（優先順は正規化）になる', async () => {
    mockSettings.mockResolvedValue({
      ...DEFAULT_SETTINGS,
      inboxMainKindOrder: ['audio', 'audio', 'text'],
      inboxVariantContentTypes: { images: 'manga', audio: 'audio' }
    });
    const view = setup(detailOf());
    expect(envOf(view)).toEqual({
      kindOrder: ['images', 'video', 'audio', 'text', 'other'],
      variantDefaults: { images: 'cg', audio: 'voice' },
      existingVariantCount: 0
    });
    await waitFor(() =>
      expect(envOf(view)).toEqual({
        kindOrder: ['audio', 'text', 'images', 'video', 'other'],
        variantDefaults: { images: 'manga', audio: 'audio' },
        existingVariantCount: 0
      })
    );
  });

  it('読み込みに失敗したら既定値のまま（ダイアログは待たせない）', async () => {
    mockSettings.mockRejectedValue(new Error('network'));
    const view = setup(detailOf());
    await waitFor(() => expect(mockSettings).toHaveBeenCalled());
    await waitFor(() => expect(view.result.current.dialogProps.metadata).not.toBeNull());
    expect(envOf(view)).toEqual({
      kindOrder: ['images', 'video', 'audio', 'text', 'other'],
      variantDefaults: { images: 'cg', audio: 'voice' },
      existingVariantCount: 0
    });
  });

  it('既存の差分スロットの数を existingVariantCount に渡す（この採録の載せ込み済みは数えない）', async () => {
    const own = {
      id: 'variant_collected_6',
      type: 'variant' as const,
      files: [],
      label: '',
      contentTypeId: 'voice',
      collectedFiles: {
        collectedId: 12,
        setId: 6,
        kind: 'audio' as const,
        fileCount: 1,
        totalBytes: 1,
        exts: [],
        platformName: 'サイトA',
        externalId: 'RJ01'
      }
    };
    const manual = { ...own, id: 'variant_1', collectedFiles: undefined };
    const view = setup(detailOf(), [mainSlotOf(), manual, own]);
    await waitFor(() => expect(envOf(view)).toMatchObject({ existingVariantCount: 1 }));
  });

  it('採録の候補が無ければ設定を読まない', async () => {
    mockResolved.mockResolvedValue(null as never);
    renderHook(
      () =>
        useAddCollectedWiring({
          form: baseForm(),
          files: slotsHarness().files,
          page: { setAfterCreate: vi.fn() },
          platformKind: 'purchase',
          releaseDateLabel: '発売日',
          onCollectedDrafts: vi.fn()
        }),
      { wrapper: ({ children }) => <MemoryRouter>{children}</MemoryRouter> }
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(mockSettings).not.toHaveBeenCalled();
  });
});

describe('useAddCollectedWiring - 束が無く記事本文がある採録は作品形式の既定を記事にする', () => {
  const NO_BUNDLE = {
    ...RESOLVED,
    collected: { ...RESOLVED.collected, fileSetGroups: [] },
    articleBody: '本文'
  };
  const CONFIRM_OPTS = { rememberAliases: false, aliasChanges: [], termAliasChanges: [] };

  async function confirmWith(
    patch: Parameters<ReturnType<typeof useAddCollectedWiring>['dialogProps']['onConfirm']>[0],
    opts: { resolved?: typeof NO_BUNDLE; contentTypeId?: string } = {}
  ) {
    mockResolved.mockResolvedValue(opts.resolved ?? NO_BUNDLE);
    const setContentTypeId = vi.fn();
    const { result } = renderHook(
      () =>
        useAddCollectedWiring({
          form: { ...baseForm({ contentTypeId: opts.contentTypeId ?? '' }), setContentTypeId },
          files: slotsHarness().files,
          page: { setAfterCreate: vi.fn() },
          platformKind: 'purchase',
          releaseDateLabel: '発売日',
          onCollectedDrafts: vi.fn()
        }),
      { wrapper }
    );
    await waitFor(() => expect(result.current.banner).not.toBeNull());
    act(() => {
      result.current.dialogProps.onConfirm(patch, CONFIRM_OPTS);
    });
    return setContentTypeId;
  }

  it('束なし + 本文あり + 作品形式が決まらず + フォームが空なら article にする', async () => {
    const setContentTypeId = await confirmWith({ articleBody: '本文' });
    expect(setContentTypeId).toHaveBeenCalledWith('article');
  });

  it('束があれば変えない', async () => {
    const setContentTypeId = await confirmWith(
      { articleBody: '本文' },
      { resolved: { ...RESOLVED, articleBody: '本文' } as typeof NO_BUNDLE }
    );
    expect(setContentTypeId).not.toHaveBeenCalled();
  });

  it('本文を外して確定したら変えない', async () => {
    const setContentTypeId = await confirmWith({});
    expect(setContentTypeId).not.toHaveBeenCalled();
  });

  it('取り込みで作品形式が決まった（patch.contentTypeId あり）ときは article にしない', async () => {
    const setContentTypeId = await confirmWith({ articleBody: '本文', contentTypeId: 'manga' });
    expect(setContentTypeId).not.toHaveBeenCalledWith('article');
  });

  it('フォームに既に作品形式があれば上書きしない', async () => {
    const setContentTypeId = await confirmWith({ articleBody: '本文' }, { contentTypeId: 'manga' });
    expect(setContentTypeId).not.toHaveBeenCalled();
  });
});

describe('useAddCollectedWiring - プランの候補', () => {
  const PLAN_RESOLVED = makeCollectedResolved({
    ...RESOLVED,
    collected: { ...RESOLVED.collected, fileSetGroups: [] },
    planSuggestion: {
      creatorId: 21,
      planId: 7,
      name: 'スタンダード',
      fee: 500,
      currency: 'JPY',
      requiredFee: { amount: 300, currency: 'JPY' }
    }
  });

  function planSetup(form: AddShellFormLike) {
    mockResolved.mockResolvedValue(PLAN_RESOLVED);
    const harness = slotsHarness();
    return renderHook(
      () =>
        useAddCollectedWiring({
          form,
          files: harness.files,
          page: { setAfterCreate: vi.fn() },
          platformKind: 'subscription',
          releaseDateLabel: '開始日',
          onCollectedDrafts: vi.fn()
        }),
      { wrapper }
    );
  }

  it('setPlanName を持つページ（定期購読）には plan の候補を渡す', async () => {
    const { result } = planSetup(baseForm({ setPlanName: vi.fn() }));
    await waitFor(() => expect(result.current.dialogProps.metadata).not.toBeNull());
    expect(result.current.dialogProps.metadata?.plan).toMatchObject({ name: 'スタンダード' });
  });

  it('setPlanName を持たないページ（購入など）には候補を渡さない（受け取れない行を出さない）', async () => {
    const { result } = planSetup(baseForm());
    await waitFor(() => expect(result.current.dialogProps.metadata).not.toBeNull());
    expect(result.current.dialogProps.metadata).not.toHaveProperty('plan');
  });
});

// R1: 追加ページで「本体 = 記事（ファイル無し）+ 差分 = 採録の束」が保存の入口（検証・enqueue の条件）まで通る
describe('useAddCollectedWiring - 記事本文を本体にして束をすべて差分にする', () => {
  const ARTICLE_MAIN_CONFIRM = {
    rememberAliases: false,
    aliasChanges: [],
    termAliasChanges: [],
    articleAsMain: true,
    importPlan: {
      main: null,
      variants: [
        { setId: 6, kind: 'audio' as const, contentTypeId: 'voice' },
        { setId: 9, kind: 'other' as const, contentTypeId: 'files' }
      ]
    }
  };

  it('本文は本体の下書き・作品形式は記事・本体スロットは空・束は差分スロットで、検証と enqueue 条件を通る', async () => {
    mockFiles.mockResolvedValueOnce(detailOf());
    mockFiles.mockResolvedValue(detailOf());
    const harness = slotsHarness();
    const setContentTypeId = vi.fn();
    const setAllowEmptyMain = vi.fn();
    const onCollectedDrafts = vi.fn();
    const form = baseForm({
      contentTypeId: 'manga',
      masterData: {
        ...baseForm().masterData!,
        contentTypes: [
          { id: 'manga', name: '漫画' },
          { id: 'article', name: '記事' }
        ]
      },
      setContentTypeId,
      setAllowEmptyMain
    });
    const { result } = renderHook(
      () =>
        useAddCollectedWiring({
          form,
          files: harness.files,
          page: { setAfterCreate: vi.fn() },
          platformKind: 'purchase',
          releaseDateLabel: '発売日',
          onCollectedDrafts
        }),
      { wrapper }
    );
    await waitFor(() => expect(result.current.dialogProps.metadata).not.toBeNull());

    act(() => {
      result.current.dialogProps.onConfirm(
        { articleBody: '本文 ![](ta:images/1)' },
        ARTICLE_MAIN_CONFIRM
      );
    });
    await waitFor(() => expect(result.current.dialogProps.open).toBe(false));

    // 作品形式はパッチ経由で記事へ・本文のみの作品として保存を許可
    expect(setContentTypeId).toHaveBeenCalledWith('article');
    expect(setAllowEmptyMain).toHaveBeenCalledWith(true);
    // 本文は本体の下書き（採録の id 付き）
    const drafts = onCollectedDrafts.mock.calls.at(-1)?.[0] as ArticleDraft[];
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({ target: 'main', collectedId: 12 });
    // 本体スロットは空・束は差分スロット
    await waitFor(() => expect(harness.slots()).toHaveLength(3));
    const slots = harness.slots();
    expect(slots[0]).toMatchObject({ id: 'main', type: 'main', files: [] });
    expect(slots[0].collectedFiles).toBeUndefined();
    expect(slots.slice(1).map((s) => [s.type, s.contentTypeId, s.collectedFiles?.setId])).toEqual([
      ['variant', 'voice', 6],
      ['variant', 'files', 9]
    ]);
    // 保存の入口: 検証を通り（本体のファイル無しは記事なので可）、積むものがある
    const setError = vi.fn();
    const valid = runAddValidation({
      title: '魔女の旅',
      contentTypeId: 'article',
      extraErrors: {},
      fileSlots: slots,
      requireMainSlot: true,
      setFormErrors: vi.fn(),
      setError,
      setVariantErrors: vi.fn()
    });
    expect(valid).toBe(true);
    expect(setError).not.toHaveBeenCalled();
    expect(slots.some(slotHasContent)).toBe(true);
  });
});
