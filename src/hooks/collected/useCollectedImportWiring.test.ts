import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

vi.mock('../../services/api', () => ({
  api: {
    rememberRoleAliases: vi.fn(),
    rememberTermAliases: vi.fn(),
    rememberPayeeCreator: vi.fn(),
    rememberSitePublisher: vi.fn(),
    attachCollected: vi.fn(),
    createPriceRecord: vi.fn()
  }
}));

import { api } from '../../services/api';
import type { CollectedResolved } from '../../services/api/inboxApi';
import type { MetadataImportFormBridge } from '../fileMetadata/metadataImportBridge';
import type { CollectedFilesImportRequest } from '../../utils/collected/collectedTypes';
import { isDraftDirty, type ArticleDraft } from '../../utils/articleDrafts/articleDraftSummary';
import { makeCollectedResolved } from '../../test-utils/makeCollectedResolved';
import { useCollectedImportWiring } from './useCollectedImportWiring';

const mockRemember = vi.mocked(api.rememberRoleAliases);
const mockRememberTerms = vi.mocked(api.rememberTermAliases);
const mockRememberPayee = vi.mocked(api.rememberPayeeCreator);
const mockRememberPublisher = vi.mocked(api.rememberSitePublisher);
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
      creators: [{ name: '謎の人', sourceRole: '謎の表記' }],
      tagNames: [],
      description: '説明文'
    },
    hasThumbnail: true,
    thumbnailUrl: '/api/inbox/collected/12/thumbnail'
  },
  resolved: {
    creators: [{ name: '謎の人', sourceRole: '謎の表記', roleId: null, creatorId: null }]
  }
});

// context.fileSets（追加ページのみ）を持つ採録。images・ready なので 1 枚目の URL も立つ
const RESOLVED_WITH_FILES: CollectedResolved = {
  ...RESOLVED,
  collected: {
    ...RESOLVED.collected,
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
      }
    ]
  }
};

const PLAN = { main: 5, variants: [] };

function formBridge(overrides: Partial<MetadataImportFormBridge> = {}): MetadataImportFormBridge {
  return {
    title: '',
    setTitle: vi.fn(),
    releaseDate: '',
    setReleaseDate: vi.fn(),
    contentTypeId: 'manga',
    setContentTypeId: vi.fn(),
    creators: [],
    setCreators: vi.fn(),
    tags: [],
    setTags: vi.fn(),
    allTags: [],
    openNewTagDialog: vi.fn(),
    publisherName: '',
    setPublisherName: vi.fn(),
    setPlatformId: vi.fn(),
    setExternalId: vi.fn(),
    setUrl: vi.fn(),
    ...overrides
  };
}

function setup(
  form = formBridge(),
  candidate: CollectedResolved | null = RESOLVED,
  target: 'add' | 'edit' = 'add',
  releaseDateLabel = '発売日',
  onImportFiles?: (request: CollectedFilesImportRequest) => Promise<string | null>,
  onCollectedDrafts: (drafts: ArticleDraft[]) => void = vi.fn()
) {
  const setThumbnailFromFile = vi.fn();
  const onCandidateConsumed = vi.fn();
  const view = renderHook(
    (p: { candidate: CollectedResolved | null }) =>
      useCollectedImportWiring({
        form,
        target,
        candidate: p.candidate,
        hasMainFiles: false,
        creatorTypes: [{ id: 'author', name: '作者' }],
        supportedCurrencies: ['JPY'],
        canSetListPrice: true,
        releaseDateLabel,
        setThumbnailFromFile,
        onCandidateConsumed,
        onImportFiles,
        onCollectedDrafts
      }),
    { initialProps: { candidate } }
  );
  return { ...view, form, setThumbnailFromFile, onCandidateConsumed };
}

const CONFIRM = {
  rememberAliases: true,
  aliasChanges: [],
  termAliasChanges: []
};
const ALIAS = { sourceRole: '謎の表記', from: null, to: 'author' };
const TERM_CHANGE = {
  kind: 'workFormat' as const,
  sourceTerm: 'コミック',
  from: null,
  to: 'manga'
};

beforeEach(() => {
  mockRemember.mockReset();
  mockRememberTerms.mockReset();
  mockRememberPayee.mockReset();
  mockRememberPayee.mockResolvedValue({ outcome: 'created' });
  mockRememberPublisher.mockReset();
  mockRememberPublisher.mockResolvedValue({ outcome: 'created' });
  mockAttach.mockReset();
  mockCreatePriceRecord.mockReset();
  mockRemember.mockResolvedValue([]);
  mockRememberTerms.mockResolvedValue([]);
  mockAttach.mockResolvedValue({
    contentId: 9,
    platformId: 3,
    externalId: 'RJ01',
    urlFilled: true,
    purchase: 'none' as const
  });
  mockCreatePriceRecord.mockResolvedValue({ id: 'p1' } as never);
  // 配信口から取った画像を File にしてサムネイル欄へ入れる経路。jsdom には無いので差し替える
  globalThis.fetch = vi.fn(async () => ({
    ok: true,
    blob: async () => new Blob(['png'], { type: 'image/png' })
  })) as unknown as typeof fetch;
  URL.createObjectURL = vi.fn(() => 'blob:preview');
});

describe('useCollectedImportWiring - 開閉', () => {
  it('candidate が来たら一度だけ自動で開き、閉じたら再オープンしない', () => {
    const { result, rerender } = setup();
    expect(result.current.dialogProps.open).toBe(true);
    expect(result.current.dialogProps.collected?.collectedId).toBe(12);
    expect(result.current.dialogProps.metadata?.source).toBe('collected');

    act(() => result.current.dialogProps.onCancel());
    expect(result.current.dialogProps.open).toBe(false);

    rerender({ candidate: RESOLVED });
    expect(result.current.dialogProps.open).toBe(false);
  });

  // 呼び名の計算自体は releaseDateLabelOf の責務。ここでは呼び出し側が渡した文字列が
  // そのまま dialogProps へ届くことだけを確認する（SNS ページを想定して投稿日で検算）
  it('呼び出し側が渡した日付欄の呼び名をそのまま dialogProps へ渡す', () => {
    const { result } = setup(formBridge(), RESOLVED, 'add', '投稿日');
    expect(result.current.dialogProps.releaseDateLabel).toBe('投稿日');
  });

  it('candidate が無ければ開かず、バナーも出ない', () => {
    const { result } = setup(formBridge(), null);
    expect(result.current.dialogProps.open).toBe(false);
    expect(result.current.banner).toBeNull();
  });

  it('バナーは採録の題名を持ち、「取り込む」で開き直せる', () => {
    const { result } = setup();
    act(() => result.current.dialogProps.onCancel());
    expect(result.current.banner?.title).toBe('魔女の旅');

    act(() => result.current.banner?.onImport());
    expect(result.current.dialogProps.open).toBe(true);
  });

  it('バナーの「解除」で candidate を手放し、保存後の副作用も残さない', async () => {
    const { result, onCandidateConsumed } = setup();
    act(() => result.current.banner?.onDismiss());
    expect(onCandidateConsumed).toHaveBeenCalledTimes(1);
    expect(result.current.dialogProps.open).toBe(false);
    await expect(result.current.afterSave(9)).resolves.toBeNull();
  });
});

describe('useCollectedImportWiring - 確定', () => {
  it('ダイアログの onConfirm はパッチをフォームへ流して閉じる', async () => {
    const { result, form } = setup();
    await act(async () => {
      result.current.dialogProps.onConfirm({ title: '魔女の旅' }, CONFIRM);
    });
    await waitFor(() => expect(form.setTitle).toHaveBeenCalledWith('魔女の旅'));
    expect(result.current.dialogProps.open).toBe(false);
  });

  it('鍵・URL を setter へ流し、サムネは配信口から File 化して入れる', async () => {
    const { result, form, setThumbnailFromFile } = setup();
    await act(async () => {
      await result.current.applyPatch(
        {
          platformId: 3,
          externalId: 'RJ01',
          url: 'https://example.test/item/RJ01',
          thumbnailUrl: '/api/inbox/collected/12/thumbnail'
        },
        CONFIRM
      );
    });

    expect(form.setPlatformId).toHaveBeenCalledWith(3);
    expect(form.setExternalId).toHaveBeenCalledWith('RJ01');
    expect(form.setUrl).toHaveBeenCalledWith('https://example.test/item/RJ01');
    expect(globalThis.fetch).toHaveBeenCalledWith('/api/inbox/collected/12/thumbnail');
    const [file, preview] = setThumbnailFromFile.mock.calls[0];
    expect(file).toBeInstanceOf(File);
    expect((file as File).name).toBe('thumbnail.png');
    expect((file as File).type).toBe('image/png');
    expect(preview).toBe('blob:preview');
  });

  it('importPlan が無くても束の一覧があれば、空の計画で onImportFiles を呼ぶ（前回の束を外すため）', async () => {
    const onImportFiles = vi.fn(async () => null);
    const { result } = setup(formBridge(), RESOLVED_WITH_FILES, 'add', '発売日', onImportFiles);
    await act(async () => {
      await result.current.applyPatch({}, CONFIRM);
    });
    expect(onImportFiles).toHaveBeenCalledWith(
      expect.objectContaining({ plan: { main: null, variants: [] } })
    );
  });

  it('onImportFiles が無ければ呼ばない（編集ページ）', async () => {
    const { result } = setup(formBridge(), RESOLVED_WITH_FILES, 'add', '発売日');
    await act(async () => {
      await result.current.applyPatch({}, CONFIRM);
    });
    expect(result.current.error).toBeNull();
  });

  it('覚える対応があれば保存を待たず即時に rememberRoleAliases を呼ぶ', async () => {
    const { result } = setup();
    await act(async () => {
      await result.current.applyPatch({}, { ...CONFIRM, aliasChanges: [ALIAS] });
    });
    expect(mockRemember).toHaveBeenCalledWith([
      { platformId: 3, sourceRole: '謎の表記', creatorTypeId: 'author' }
    ]);
  });

  it('対応が空 / 覚えるを外したら呼ばない', async () => {
    const { result } = setup();
    await act(async () => {
      await result.current.applyPatch({}, CONFIRM);
      await result.current.applyPatch(
        {},
        { ...CONFIRM, rememberAliases: false, aliasChanges: [ALIAS] }
      );
    });
    expect(mockRemember).not.toHaveBeenCalled();
  });

  // 対応表は付随機能。覚えられなくても取り込み自体は止めない
  it('覚えるのに失敗しても取り込みは続き、error に文言が載る', async () => {
    mockRemember.mockRejectedValue(new Error('500'));
    const { result, form } = setup();
    await act(async () => {
      await result.current.applyPatch({ title: 'A' }, { ...CONFIRM, aliasChanges: [ALIAS] });
    });
    expect(form.setTitle).toHaveBeenCalledWith('A');
    expect(result.current.error).toMatch(/覚えられませんでした/);
  });

  it('確定後のバナーは取り込み済みを示す', async () => {
    const { result } = setup();
    await act(async () => {
      await result.current.applyPatch({}, CONFIRM);
    });
    expect(result.current.banner?.applied).toBe(true);
  });
});

describe('useCollectedImportWiring - 作品ファイルの取り込み（extras.importPlan）', () => {
  it('importPlan があれば onImportFiles に collectedId / platformName / externalId / plan / sets を渡す', async () => {
    const onImportFiles = vi.fn(async () => null);
    const { result } = setup(formBridge(), RESOLVED_WITH_FILES, 'add', '発売日', onImportFiles);
    await act(async () => {
      await result.current.applyPatch({}, { ...CONFIRM, importPlan: PLAN });
    });
    expect(onImportFiles).toHaveBeenCalledWith({
      collectedId: 12,
      platformName: 'サイトA',
      externalId: 'RJ01',
      plan: PLAN,
      sets: [
        {
          collectedId: 12,
          setId: 5,
          kind: 'images',
          fileCount: 3,
          totalBytes: 300,
          status: 'ready'
        }
      ]
    });
  });

  // 「載せ直し」で既に入れたサムネイルを消さないため、作品ファイルを先に載せる
  it('onImportFiles をサムネイルの取り込みより先に呼ぶ', async () => {
    const order: string[] = [];
    const onImportFiles = vi.fn(async () => {
      order.push('files');
      return null;
    });
    const { result, setThumbnailFromFile } = setup(
      formBridge(),
      RESOLVED_WITH_FILES,
      'add',
      '発売日',
      onImportFiles
    );
    setThumbnailFromFile.mockImplementation(() => order.push('thumbnail'));
    await act(async () => {
      await result.current.applyPatch(
        { thumbnailUrl: '/api/inbox/collected/12/thumbnail' },
        { ...CONFIRM, importPlan: PLAN }
      );
    });
    expect(order).toEqual(['files', 'thumbnail']);
  });

  it('onImportFiles が失敗理由を返したら error に載る（取り込み自体は続く）', async () => {
    const onImportFiles = vi.fn(async () => 'この作品ファイルは取り込み済みです');
    const { result, form } = setup(
      formBridge(),
      RESOLVED_WITH_FILES,
      'add',
      '発売日',
      onImportFiles
    );
    await act(async () => {
      await result.current.applyPatch({ title: 'A' }, { ...CONFIRM, importPlan: PLAN });
    });
    expect(form.setTitle).toHaveBeenCalledWith('A');
    expect(result.current.error).toBe('この作品ファイルは取り込み済みです');
  });

  it('thumbnailSource が files なら作品ファイルの1枚目をサムネイルへ入れる（拡張の URL は使わない）', async () => {
    const { result, setThumbnailFromFile } = setup(
      formBridge(),
      RESOLVED_WITH_FILES,
      'add',
      '発売日',
      vi.fn(async () => null)
    );
    await act(async () => {
      await result.current.applyPatch(
        { thumbnailUrl: '/api/inbox/collected/12/thumbnail' },
        { ...CONFIRM, importPlan: PLAN, thumbnailSource: 'files' }
      );
    });
    expect(globalThis.fetch).toHaveBeenCalledWith('/api/inbox/collected/12/files/0?kind=images');
    expect(setThumbnailFromFile).toHaveBeenCalledTimes(1);
  });

  it('thumbnailSource が extension（既定）なら patch の thumbnailUrl をそのまま使う', async () => {
    const { result } = setup(
      formBridge(),
      RESOLVED_WITH_FILES,
      'add',
      '発売日',
      vi.fn(async () => null)
    );
    await act(async () => {
      await result.current.applyPatch(
        { thumbnailUrl: '/api/inbox/collected/12/thumbnail' },
        { ...CONFIRM, importPlan: PLAN, thumbnailSource: 'extension' }
      );
    });
    expect(globalThis.fetch).toHaveBeenCalledWith('/api/inbox/collected/12/thumbnail');
  });
});

describe('useCollectedImportWiring - 作品形式・レーティングの対応を覚える', () => {
  it('覚える対応があれば保存を待たず即時に rememberTermAliases を呼ぶ', async () => {
    const { result } = setup();
    await act(async () => {
      await result.current.applyPatch({}, { ...CONFIRM, termAliasChanges: [TERM_CHANGE] });
    });
    expect(mockRememberTerms).toHaveBeenCalledWith([
      { platformId: 3, kind: 'workFormat', sourceTerm: 'コミック', targetId: 'manga' }
    ]);
  });

  it('役割と用語の両方に差分があれば両方呼ぶ', async () => {
    const { result } = setup();
    await act(async () => {
      await result.current.applyPatch(
        {},
        { ...CONFIRM, aliasChanges: [ALIAS], termAliasChanges: [TERM_CHANGE] }
      );
    });
    expect(mockRemember).toHaveBeenCalledTimes(1);
    expect(mockRememberTerms).toHaveBeenCalledTimes(1);
  });

  it('対応が空 / 覚えるを外したら呼ばない', async () => {
    const { result } = setup();
    await act(async () => {
      await result.current.applyPatch({}, CONFIRM);
      await result.current.applyPatch(
        {},
        { ...CONFIRM, rememberAliases: false, termAliasChanges: [TERM_CHANGE] }
      );
    });
    expect(mockRememberTerms).not.toHaveBeenCalled();
  });

  it('覚えるのに失敗しても取り込みは続き、error に文言が載る', async () => {
    mockRememberTerms.mockRejectedValue(new Error('500'));
    const { result, form } = setup();
    await act(async () => {
      await result.current.applyPatch(
        { title: 'A' },
        { ...CONFIRM, termAliasChanges: [TERM_CHANGE] }
      );
    });
    expect(form.setTitle).toHaveBeenCalledWith('A');
    expect(result.current.error).toMatch(/覚えられませんでした/);
  });
});

describe('useCollectedImportWiring - 作者のサイト上の ID の対応を覚える', () => {
  const WITH_ID = makeCollectedResolved({
    ...RESOLVED,
    collected: {
      ...RESOLVED.collected,
      payload: {
        ...RESOLVED.collected.payload,
        primaryCreator: '山田',
        primaryCreatorExternalId: 'u-1'
      }
    },
    resolved: { primaryCreator: { name: '山田', creatorId: 21 } }
  });
  // 作者欄（クリエイター）を持つフォーム。setPublisherName が無ければ代表者はクリエイター
  const creatorForm = (authorId: number | null = null) =>
    formBridge({
      setPublisherName: undefined,
      publisherName: undefined,
      authorName: '',
      authorId,
      setAuthorName: vi.fn()
    });
  const PATCH = { primaryEntity: { id: 21, name: '山田' } };

  // 購入ページの作者（purchaseAuthor）はクリエイター。パブリッシャーの対応ではなく作者の対応へ入る
  it('購入の作者を取り込むと、作者の対応へ覚え、パブリッシャーの対応は覚えない', async () => {
    const withBoth: CollectedResolved = {
      ...WITH_ID,
      collected: {
        ...WITH_ID.collected,
        payload: { ...WITH_ID.collected.payload, publisherExternalId: 'circle-1' }
      }
    };
    const { result } = setup(formBridge({ publisherName: '', publisherId: null }), withBoth);
    await act(async () => {
      await result.current.applyPatch({ purchaseAuthor: { id: 21, name: '山田' } }, CONFIRM);
    });
    expect(mockRememberPayee).toHaveBeenCalledWith({
      platformId: 3,
      payeeExternalId: 'u-1',
      creatorId: 21
    });
    expect(mockRememberPublisher).not.toHaveBeenCalled();
  });

  it('確定した作者が決まっていれば (platformId, ID) → creatorId を覚える', async () => {
    const { result } = setup(creatorForm(), WITH_ID);
    await act(async () => {
      await result.current.applyPatch(PATCH, CONFIRM);
    });
    expect(mockRememberPayee).toHaveBeenCalledWith({
      platformId: 3,
      payeeExternalId: 'u-1',
      creatorId: 21
    });
  });

  it('チェック OFF・ID 無し・作者未確定・同じ対応のときは呼ばない', async () => {
    const { result } = setup(creatorForm(), WITH_ID);
    const noId = setup(creatorForm(), RESOLVED);
    const same = setup(
      creatorForm(),
      makeCollectedResolved({
        ...WITH_ID,
        resolved: { primaryCreator: { name: '山田', creatorId: 21, matchedBy: 'externalId' } }
      })
    );
    await act(async () => {
      await result.current.applyPatch(PATCH, { ...CONFIRM, rememberAliases: false });
      await result.current.applyPatch({ primaryEntity: { id: null, name: '新人' } }, CONFIRM);
      await noId.result.current.applyPatch(PATCH, CONFIRM);
      await same.result.current.applyPatch(PATCH, CONFIRM);
    });
    expect(mockRememberPayee).not.toHaveBeenCalled();
  });

  it('覚えるのに失敗しても取り込みは続き、error に文言が載る', async () => {
    mockRememberPayee.mockRejectedValue(new Error('500'));
    const { result, form } = setup(creatorForm(), WITH_ID);
    await act(async () => {
      await result.current.applyPatch({ ...PATCH, title: 'A' }, CONFIRM);
    });
    expect(form.setTitle).toHaveBeenCalledWith('A');
    expect(result.current.error).toMatch(/作者の対応を覚えられませんでした/);
  });
});

describe('useCollectedImportWiring - サークルのサイト上の ID の対応を覚える', () => {
  const WITH_ID = makeCollectedResolved({
    ...RESOLVED,
    collected: {
      ...RESOLVED.collected,
      payload: {
        ...RESOLVED.collected.payload,
        publisher: 'サークルA',
        publisherExternalId: 'circle-1'
      }
    },
    resolved: { publisher: { name: 'サークルA', id: 11 } }
  });
  const PATCH = { publisherName: 'サークルA', publisherId: 11 };

  it('購入ページで確定したサークルが決まっていれば (platformId, ID) → publisherId を覚える', async () => {
    const { result } = setup(formBridge(), WITH_ID);
    await act(async () => {
      await result.current.applyPatch(PATCH, CONFIRM);
    });
    expect(mockRememberPublisher).toHaveBeenCalledWith({
      platformId: 3,
      publisherExternalId: 'circle-1',
      publisherId: 11
    });
  });

  it('サークルを取り込まなければフォームの今のサークル（確定済みの id）を覚える', async () => {
    const { result } = setup(formBridge({ publisherName: 'サークルA', publisherId: 8 }), WITH_ID);
    await act(async () => {
      await result.current.applyPatch({ title: 'A' }, CONFIRM);
    });
    expect(mockRememberPublisher).toHaveBeenCalledWith(expect.objectContaining({ publisherId: 8 }));
  });

  it('作者欄のページ・チェック OFF・ID 無しでは呼ばない', async () => {
    const creatorForm = formBridge({
      setPublisherName: undefined,
      publisherName: undefined,
      authorName: '',
      setAuthorName: vi.fn()
    });
    const creatorPage = setup(creatorForm, WITH_ID);
    const unchecked = setup(formBridge(), WITH_ID);
    const noId = setup(formBridge(), RESOLVED);
    await act(async () => {
      await creatorPage.result.current.applyPatch(PATCH, CONFIRM);
      await unchecked.result.current.applyPatch(PATCH, { ...CONFIRM, rememberAliases: false });
      await noId.result.current.applyPatch(PATCH, CONFIRM);
    });
    expect(mockRememberPublisher).not.toHaveBeenCalled();
  });

  it('覚えるのに失敗しても取り込みは続き、error に文言が載る', async () => {
    mockRememberPublisher.mockRejectedValue(new Error('500'));
    const { result, form } = setup(formBridge(), WITH_ID);
    await act(async () => {
      await result.current.applyPatch({ ...PATCH, title: 'A' }, CONFIRM);
    });
    expect(form.setTitle).toHaveBeenCalledWith('A');
    expect(result.current.error).toMatch(/パブリッシャーの対応を覚えられませんでした/);
  });
});

describe('useCollectedImportWiring - 定価の副作用ルーティング（F5）', () => {
  // 追加ページはフォームの価格欄（setListPrice）へ入るので、副作用には渡さない（二重に作らない）
  it('追加ページでは afterSave の副作用に listPrice を載せない', async () => {
    const { result } = setup(formBridge(), RESOLVED, 'add');
    await act(async () => {
      await result.current.applyPatch({ listPrice: { price: 1200, currency: 'JPY' } }, CONFIRM);
    });
    await result.current.afterSave(9);
    expect(mockCreatePriceRecord).not.toHaveBeenCalled();
  });

  // 編集ページには価格欄が無いので、保存後の副作用で PriceRecord を作る
  it('編集ページでは afterSave の副作用に listPrice を載せる', async () => {
    const { result } = setup(formBridge(), RESOLVED, 'edit');
    await act(async () => {
      await result.current.applyPatch({ listPrice: { price: 1200, currency: 'JPY' } }, CONFIRM);
    });
    await result.current.afterSave(9);
    expect(mockCreatePriceRecord).toHaveBeenCalledWith(9, {
      priceType: 'list',
      price: 1200,
      currency: 'JPY'
    });
  });
});

describe('useCollectedImportWiring - 記事の下書き', () => {
  const lastDrafts = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)![0] as ArticleDraft[];

  it('記事本文は collectedPost の下書きになる（採録の id・出所の URL・触っていない = initial と同じ）', async () => {
    const onDrafts = vi.fn();
    const { result } = setup(formBridge(), RESOLVED, 'add', '発売日', undefined, onDrafts);
    await act(async () => {
      await result.current.applyPatch({ articleBody: '本文 ![](ta:images/1)' }, CONFIRM);
    });
    const [draft, ...rest] = lastDrafts(onDrafts);
    expect(rest).toEqual([]);
    expect(draft).toMatchObject({
      origin: 'collectedPost',
      collectedId: 12,
      articleId: null,
      removed: false
    });
    expect(draft.form).toMatchObject({
      title: '魔女の旅',
      body: '本文 ![](ta:images/1)',
      sourceUrl: 'https://example.test/item/RJ01'
    });
    expect(draft.initial).toBe(draft.form);
    expect(isDraftDirty(draft)).toBe(true);
  });

  it('説明文は下書きにせず、基本情報の紹介文欄（setDescription）へ入れる', async () => {
    const onDrafts = vi.fn();
    const setDescription = vi.fn();
    const { result } = setup(
      formBridge({ setDescription }),
      RESOLVED,
      'add',
      '発売日',
      undefined,
      onDrafts
    );
    await act(async () => {
      await result.current.applyPatch({ description: '説明文', articleBody: '本文' }, CONFIRM);
    });
    expect(setDescription).toHaveBeenCalledWith('説明文');
    expect(lastDrafts(onDrafts).map((d) => d.origin)).toEqual(['collectedPost']);
  });

  it('記事を選ばない再確定でも空の配列で呼ぶ（触っていない下書きを消すため）', async () => {
    const onDrafts = vi.fn();
    const { result } = setup(formBridge(), RESOLVED, 'add', '発売日', undefined, onDrafts);
    await act(async () => {
      await result.current.applyPatch({ articleBody: '本文' }, CONFIRM);
    });
    await act(async () => {
      await result.current.applyPatch({}, CONFIRM);
    });
    expect(onDrafts).toHaveBeenCalledTimes(2);
    expect(lastDrafts(onDrafts)).toEqual([]);
  });

  it('採録の解除（バナーの外す）でも空の配列で呼ぶ', async () => {
    const onDrafts = vi.fn();
    const { result } = setup(formBridge(), RESOLVED, 'add', '発売日', undefined, onDrafts);
    act(() => result.current.banner!.onDismiss());
    expect(onDrafts).toHaveBeenCalledWith([]);
  });

  it('保存後（onSaved）では下書きに触らない', async () => {
    const onDrafts = vi.fn();
    const { result } = setup(formBridge(), RESOLVED, 'add', '発売日', undefined, onDrafts);
    act(() => result.current.onSaved());
    expect(onDrafts).not.toHaveBeenCalled();
  });
});

describe('useCollectedImportWiring - 保存後', () => {
  it('afterSave は attach を一回だけ実行し（記事は作らない）、二度目は null', async () => {
    const { result } = setup();
    await act(async () => {
      await result.current.applyPatch({ description: '説明文' }, { ...CONFIRM });
    });

    const first = await result.current.afterSave(9);
    expect(first?.purchaseRecorded).toBe(false);
    expect(mockAttach).toHaveBeenCalledWith({
      platform: 'サイトA',
      externalId: 'RJ01',
      contentId: 9,
      // 採録に買った事実が無いので取り込みも起きない
      recordPurchase: false
    });
    // 説明文は保存前の下書きになった。保存後の副作用では記事を作らない

    await expect(result.current.afterSave(9)).resolves.toBeNull();
    expect(mockAttach).toHaveBeenCalledTimes(1);
  });

  it('確定していなければ afterSave は何もしない', async () => {
    const { result } = setup();
    await expect(result.current.afterSave(9)).resolves.toBeNull();
    expect(mockAttach).not.toHaveBeenCalled();
  });

  it('onSaved で candidate を手放し、続けて別作品を登録しても同じ鍵で attach しない', async () => {
    const { result, onCandidateConsumed } = setup();
    await act(async () => {
      await result.current.applyPatch({}, CONFIRM);
    });

    act(() => result.current.onSaved());

    expect(onCandidateConsumed).toHaveBeenCalledTimes(1);
    await expect(result.current.afterSave(10)).resolves.toBeNull();
    expect(mockAttach).not.toHaveBeenCalled();
  });
});
