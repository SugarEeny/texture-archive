import { describe, expect, it } from 'vitest';
import type { CollectedResolved } from '../../services/api/inboxApi';
import { toExtractedMetadata } from './toExtractedMetadata';

/** サーバの resolved 応答。テストごとに必要な分だけ上書きする */
const RESOLVED: CollectedResolved = {
  collected: {
    id: 12,
    platformId: 3,
    platform: 'サイトA',
    platformProvisional: false,
    externalId: 'RJ01',
    url: 'https://example.test/item/RJ01',
    payload: {
      title: '魔女の旅',
      altTitle: '第1話',
      primaryCreator: 'サークルA',
      creators: [
        { name: '山田太郎', sourceRole: '原作' },
        { name: '謎の人', sourceRole: '謎の表記' }
      ],
      tagNames: ['ふぁんたじー', '冒険'],
      publisher: 'さんぷる社',
      seriesName: '魔女の旅',
      volNumber: 3,
      releaseDate: '2020-05-03',
      price: 1200,
      currency: 'JPY',
      description: '説明文'
    },
    missing: [],
    articleBodyLength: null,
    hasThumbnail: true,
    thumbnailUrl: '/api/inbox/collected/12/thumbnail',
    linkedContent: null,
    moduleVersion: 1,
    collectedAt: '2026-09-01T00:00:00.000Z',
    receivedAt: '2026-09-01T00:00:01.000Z',
    purchased: false,
    fileSetGroups: []
  },
  articleBody: null,
  resolved: {
    creators: [
      { name: '山田太郎', sourceRole: '原作', roleId: 'author', creatorId: 21 },
      { name: '謎の人', sourceRole: '謎の表記', roleId: null, creatorId: null }
    ],
    primaryCreator: { name: 'サークルA', creatorId: 30 },
    tags: [
      { name: 'ふぁんたじー', tagIds: [10], tagTitles: ['ファンタジー'] },
      { name: '冒険', tagIds: [], tagTitles: [] }
    ],
    publisher: { name: 'さんぷる社', id: 5 },
    series: { name: '魔女の旅', id: null },
    workFormat: { name: 'コミック', contentTypeId: 'manga' },
    ageRating: { name: '全年齢', maturityRatingId: 'all' }
  },
  linkedContent: null,
  purchase: null,
  planSuggestion: null,
  hasDescription: null,
  hasListPrice: null,
  hasPaidPrice: null,
  hasCollectedArticle: null
};

const ADD = { target: 'add' as const, supportedCurrencies: ['JPY', 'USD'], canSetListPrice: true };
const EDIT = {
  target: 'edit' as const,
  supportedCurrencies: ['JPY', 'USD'],
  canSetListPrice: false
};

describe('toExtractedMetadata - metadata', () => {
  it('source は collected で、本文の項目をそのまま写す', () => {
    const { metadata } = toExtractedMetadata(RESOLVED, ADD);
    expect(metadata).toMatchObject({
      source: 'collected',
      title: '魔女の旅',
      altTitle: '第1話',
      primaryCreator: 'サークルA',
      publisher: 'さんぷる社',
      seriesName: '魔女の旅',
      volNumber: 3,
      releaseDate: '2020-05-03',
      description: '説明文',
      url: 'https://example.test/item/RJ01'
    });
  });

  it('記事本文は resolved.articleBody があるときだけ metadata に入る', () => {
    expect(toExtractedMetadata(RESOLVED, ADD).metadata).not.toHaveProperty('articleBody');
    const { metadata } = toExtractedMetadata({ ...RESOLVED, articleBody: '本文' }, ADD);
    expect(metadata.articleBody).toBe('本文');
  });

  it('creators は resolved の roleId / creatorId 込みで同順', () => {
    const { metadata } = toExtractedMetadata(RESOLVED, ADD);
    expect(metadata.creators).toEqual([
      { name: '山田太郎', sourceRole: '原作', roleId: 'author', creatorId: 21 },
      { name: '謎の人', sourceRole: '謎の表記', roleId: null, creatorId: null }
    ]);
  });

  it('tags は名前（登録済みは本来の名前）と tagIds を同順で持つ', () => {
    const { metadata } = toExtractedMetadata(RESOLVED, ADD);
    expect(metadata.tagNames).toEqual(['ファンタジー', '冒険']);
    expect(metadata.tagIds).toEqual([[10], []]);
  });

  it('定価は通貨がフォームで選べて定価欄があるときだけ載る', () => {
    expect(toExtractedMetadata(RESOLVED, ADD).metadata.listPrice).toEqual({
      price: 1200,
      currency: 'JPY'
    });
  });

  // Select に出せない通貨を入れると保存時に落ちる。載せずに人が打つ
  it('通貨がフォームの選択肢に無ければ定価を載せない', () => {
    const { metadata } = toExtractedMetadata(RESOLVED, { ...ADD, supportedCurrencies: ['USD'] });
    expect(metadata).not.toHaveProperty('listPrice');
  });

  it('定価欄を持たないページでは載せない', () => {
    expect(toExtractedMetadata(RESOLVED, EDIT).metadata).not.toHaveProperty('listPrice');
  });

  // 編集ページは価格欄を持たないが、保存後の副作用（F5）で作れるので canSetListPrice: true にできる
  it('編集ページでも canSetListPrice: true なら定価を読み込む', () => {
    expect(
      toExtractedMetadata(RESOLVED, { ...EDIT, canSetListPrice: true }).metadata.listPrice
    ).toEqual({ price: 1200, currency: 'JPY' });
  });

  it('価格か通貨が無ければ定価を載せない', () => {
    const noCurrency = {
      ...RESOLVED,
      collected: {
        ...RESOLVED.collected,
        payload: { ...RESOLVED.collected.payload, currency: undefined }
      }
    };
    expect(toExtractedMetadata(noCurrency, ADD).metadata).not.toHaveProperty('listPrice');
  });

  it('サムネイルは配信 URL があるときだけ載る', () => {
    expect(toExtractedMetadata(RESOLVED, ADD).metadata.thumbnailUrl).toBe(
      '/api/inbox/collected/12/thumbnail'
    );
    const none = {
      ...RESOLVED,
      collected: { ...RESOLVED.collected, hasThumbnail: false, thumbnailUrl: null }
    };
    expect(toExtractedMetadata(none, ADD).metadata).not.toHaveProperty('thumbnailUrl');
  });

  it('引けた id は載せ、null は undefined（キー無し）にする', () => {
    const { metadata } = toExtractedMetadata(RESOLVED, ADD);
    expect(metadata.publisherId).toBe(5);
    expect(metadata.primaryCreatorId).toBe(30);
    expect(metadata).not.toHaveProperty('seriesId');
  });

  it('作者が ID（対応表）で決まったら、作者欄にはマスタのクリエイターの名前が入る（サイトの表記ではない）', () => {
    const byId: CollectedResolved = {
      ...RESOLVED,
      resolved: {
        ...RESOLVED.resolved,
        primaryCreator: {
          name: 'サークルA',
          creatorId: 30,
          matchedBy: 'externalId',
          creatorName: '改名後のサークル'
        }
      }
    };
    const { metadata } = toExtractedMetadata(byId, ADD);
    expect(metadata.primaryCreator).toBe('改名後のサークル');
    expect(metadata.primaryCreatorId).toBe(30);
  });

  it('名前で引いたときと、payload に作者名が無く ID だけのときの名前', () => {
    // 名前で引いた場合は今までどおりサイトの表記
    expect(toExtractedMetadata(RESOLVED, ADD).metadata.primaryCreator).toBe('サークルA');
    // payload に作者名が無くても、ID で決まれば resolved 側の名前が入る
    const idOnly: CollectedResolved = {
      ...RESOLVED,
      collected: {
        ...RESOLVED.collected,
        payload: { ...RESOLVED.collected.payload, primaryCreator: undefined }
      },
      resolved: {
        ...RESOLVED.resolved,
        primaryCreator: {
          name: '対応先',
          creatorId: 31,
          matchedBy: 'externalId',
          creatorName: '対応先'
        }
      }
    };
    expect(toExtractedMetadata(idOnly, ADD).metadata.primaryCreator).toBe('対応先');
  });

  it('鍵（platformId / externalId）は常に載る', () => {
    const { metadata } = toExtractedMetadata(RESOLVED, EDIT);
    expect(metadata).toMatchObject({ platformId: 3, externalId: 'RJ01' });
  });

  it('作品形式・レーティングは resolved の値をそのまま写す', () => {
    const { metadata } = toExtractedMetadata(RESOLVED, ADD);
    expect(metadata.workFormat).toEqual({ name: 'コミック', contentTypeId: 'manga' });
    expect(metadata.ageRating).toEqual({ name: '全年齢', maturityRatingId: 'all' });
  });

  // payload に workFormat / ageRating が無ければ、サーバは resolved 側も null で返す
  it('resolved が null なら作品形式・レーティングは載らない', () => {
    const noTerms = {
      ...RESOLVED,
      resolved: { ...RESOLVED.resolved, workFormat: null, ageRating: null }
    };
    const { metadata } = toExtractedMetadata(noTerms, ADD);
    expect(metadata).not.toHaveProperty('workFormat');
    expect(metadata).not.toHaveProperty('ageRating');
  });
});

describe('toExtractedMetadata - context', () => {
  it('採録の所在と紐付け状況を写す（existingKey の既定は null）', () => {
    const { context } = toExtractedMetadata(RESOLVED, ADD);
    expect(context).toMatchObject({
      collectedId: 12,
      platformId: 3,
      platformName: 'サイトA',
      externalId: 'RJ01',
      linkedContent: null,
      purchase: null,
      existingKey: null
    });
  });

  // 取り込み済み（linked）の購入を出すと、再取り込みで支出が二重になる
  it('買った事実は未取り込みのときだけ文脈に載せる', () => {
    const unlinked = {
      ...RESOLVED,
      purchase: {
        purchasedAt: '2026-01-25T06:06:00.000Z',
        price: 1188,
        currency: 'JPY',
        linked: false
      }
    };
    expect(toExtractedMetadata(unlinked, EDIT).context.purchase).toEqual(unlinked.purchase);

    const linked = { ...unlinked, purchase: { ...unlinked.purchase, linked: true } };
    expect(toExtractedMetadata(linked, EDIT).context.purchase).toBeNull();
  });

  it('hasDescription も同じ（null は false）', () => {
    expect(toExtractedMetadata(RESOLVED, EDIT).context.hasDescription).toBe(false);
    const has = { ...RESOLVED, hasDescription: true };
    expect(toExtractedMetadata(has, EDIT).context.hasDescription).toBe(true);
  });

  it('hasListPrice も同じ（null は false）', () => {
    expect(toExtractedMetadata(RESOLVED, EDIT).context.hasListPrice).toBe(false);
    const has = { ...RESOLVED, hasListPrice: true };
    expect(toExtractedMetadata(has, EDIT).context.hasListPrice).toBe(true);
  });

  it('hasPaidPrice も同じ（null は false）', () => {
    expect(toExtractedMetadata(RESOLVED, EDIT).context.hasPaidPrice).toBe(false);
    const has = { ...RESOLVED, hasPaidPrice: true };
    expect(toExtractedMetadata(has, EDIT).context.hasPaidPrice).toBe(true);
  });

  // 追加ページには作品がまだ無い。contentId 付きの resolved が紛れても記事や価格の判断はしない
  it('追加ページでは hasDescription / hasListPrice / hasPaidPrice が常に false', () => {
    const both = {
      ...RESOLVED,
      hasDescription: true,
      hasListPrice: true,
      hasPaidPrice: true
    };
    const { context } = toExtractedMetadata(both, ADD);
    expect(context.hasDescription).toBe(false);
    expect(context.hasListPrice).toBe(false);
    expect(context.hasPaidPrice).toBe(false);
  });

  it('編集ページが渡した作品の鍵を existingKey に持つ', () => {
    const { context } = toExtractedMetadata(RESOLVED, {
      ...EDIT,
      existingKey: { platformId: 3, externalId: 'OLD' }
    });
    expect(context.existingKey).toEqual({ platformId: 3, externalId: 'OLD' });
  });
});

describe('toExtractedMetadata - サムネイルの既定（作品ファイルの 1 枚目・追加ページのみ）', () => {
  const imagesGroup = (kind: 'images' | 'text') => ({
    kind,
    complete: {
      setId: 1,
      kind,
      fileCount: 40,
      totalBytes: 10 * 1024 * 1024,
      completedAt: '2026-09-01T00:00:00.000Z',
      imported: null
    },
    pending: null
  });
  const withGroup = (kind: 'images' | 'text', thumb: boolean) => ({
    ...RESOLVED,
    collected: {
      ...RESOLVED.collected,
      hasThumbnail: thumb,
      thumbnailUrl: thumb ? '/api/inbox/collected/12/thumbnail' : null,
      fileSetGroups: [imagesGroup(kind)]
    }
  });

  it('拡張のサムネイルが無ければ metadata.thumbnailUrl を images の 1 枚目で埋める', () => {
    const { metadata } = toExtractedMetadata(withGroup('images', false), ADD);
    expect(metadata.thumbnailUrl).toContain('/inbox/collected/12/files/0');
    expect(metadata.thumbnailUrl).toContain('kind=images');
  });

  it('拡張のサムネイルがあれば作品ファイルでは上書きしない', () => {
    const { metadata } = toExtractedMetadata(withGroup('images', true), ADD);
    expect(metadata.thumbnailUrl).toBe('/api/inbox/collected/12/thumbnail');
  });

  it('images の束が無ければ（text だけ）thumbnailUrl は埋まらない', () => {
    const { metadata } = toExtractedMetadata(withGroup('text', false), ADD);
    expect(metadata).not.toHaveProperty('thumbnailUrl');
  });

  it('編集ページでは作品ファイルでサムネイルを埋めない', () => {
    const { metadata } = toExtractedMetadata(withGroup('images', false), EDIT);
    expect(metadata).not.toHaveProperty('thumbnailUrl');
  });
});

describe('toExtractedMetadata - 束の一覧 fileSets（fileSetGroups から・追加ページのみ）', () => {
  const group = (
    kind: 'images' | 'audio' | 'text',
    setId: number,
    state: 'ready' | 'receiving' | 'imported'
  ) => ({
    kind,
    complete:
      state === 'receiving'
        ? null
        : {
            setId,
            kind,
            fileCount: 3,
            totalBytes: 300,
            completedAt: '2026-09-01T00:00:00.000Z',
            imported: state === 'imported' ? { contentId: 1, at: '2026-09-02T00:00:00.000Z' } : null
          },
    pending:
      state === 'receiving'
        ? {
            setId,
            kind,
            fileCount: 5,
            totalBytes: 500,
            createdAt: '2026-09-01T00:00:00.000Z',
            active: false,
            stale: false
          }
        : null
  });
  const withGroups = {
    ...RESOLVED,
    collected: {
      ...RESOLVED.collected,
      fileSetGroups: [
        group('images', 1, 'ready'),
        group('audio', 2, 'receiving'),
        group('text', 3, 'imported')
      ]
    }
  };

  it('追加ページでは kind ごとの束が status 付きで context.fileSets に入る', () => {
    const { context } = toExtractedMetadata(withGroups, ADD);
    expect(context.fileSets?.map((s) => [s.collectedId, s.setId, s.kind, s.status])).toEqual([
      [12, 1, 'images', 'ready'],
      [12, 2, 'audio', 'receiving'],
      [12, 3, 'text', 'imported']
    ]);
  });

  // undefined は「束を扱わないページ」、[] は「束が無い採録」。記事本文の参照の数え方が分かれる
  it('編集ページでは持たず、追加ページで束の無い採録は空配列', () => {
    expect(toExtractedMetadata(withGroups, EDIT).context.fileSets).toBeUndefined();
    expect(toExtractedMetadata(RESOLVED, ADD).context.fileSets).toEqual([]);
  });
});
