import { describe, expect, it } from 'vitest';
import { applyMetadataImport, pickPrimaryAuthorName } from './applyMetadataImport';
import type { MetadataSelection } from './applyMetadataImport';
import type { ExtractedMetadata } from './types';
import { buildInitialSelection } from './buildInitialSelection';
import { buildImportPatch } from './buildImportPatch';

const METADATA: ExtractedMetadata = {
  source: 'comicinfo',
  title: '魔女の旅',
  altTitle: '第1話 出発',
  creators: [
    { name: '山田太郎', sourceRole: 'Writer' },
    { name: '鈴木花子', sourceRole: 'Penciller' }
  ],
  tagNames: ['ファンタジー', '冒険'],
  publisher: 'さんぷる社',
  seriesName: '魔女の旅',
  volNumber: 3,
  releaseDate: '2020-05-03'
};

/** 全項目 OFF の選択状態。テストごとに必要な分だけ ON にする */
function noneSelected(): MetadataSelection {
  return {
    title: false,
    titleSource: 'primary',
    url: false,
    listPrice: false,
    purchase: false,
    thumbnail: false,
    description: false,
    articleBody: false,
    primaryCreator: false,
    publisher: false,
    seriesName: false,
    volNumber: false,
    releaseDate: false,
    creators: [false, false],
    creatorRoles: ['author', 'illust'],
    tags: [],
    plan: false,
    contentType: false,
    maturityRating: false
  };
}

const EMPTY_CURRENT = { creators: [], tags: [] };

describe('applyMetadataImport', () => {
  it('チェックした項目だけをパッチに含める', () => {
    const selection = { ...noneSelected(), title: true, publisher: true };

    const patch = applyMetadataImport({
      metadata: METADATA,
      selection,
      current: EMPTY_CURRENT,
      target: 'main'
    });

    expect(patch).toEqual({ title: '魔女の旅', publisherName: 'さんぷる社' });
  });

  it('日時が届いたら releaseDate と releasedAt を両方載せる。日付だけなら releaseDate だけ', () => {
    const selection = { ...noneSelected(), releaseDate: true };
    const withAt = applyMetadataImport({
      metadata: { ...METADATA, releasedAt: '2020-05-03T14:52:00.000Z' },
      selection,
      current: EMPTY_CURRENT,
      target: 'main'
    });
    expect(withAt).toEqual({
      releaseDate: '2020-05-03',
      releasedAt: '2020-05-03T14:52:00.000Z'
    });
    const dateOnly = applyMetadataImport({
      metadata: METADATA,
      selection,
      current: EMPTY_CURRENT,
      target: 'main'
    });
    expect(dateOnly).not.toHaveProperty('releasedAt');
  });

  it('シリーズ・巻数・公開日は文字列に揃えて渡す', () => {
    const selection = {
      ...noneSelected(),
      seriesName: true,
      volNumber: true,
      releaseDate: true
    };

    const patch = applyMetadataImport({
      metadata: METADATA,
      selection,
      current: EMPTY_CURRENT,
      target: 'main'
    });

    expect(patch).toEqual({ seriesName: '魔女の旅', volNumber: '3', releaseDate: '2020-05-03' });
  });

  it('タイトルの別候補を選んだら Title 側を使う', () => {
    const selection = { ...noneSelected(), title: true, titleSource: 'alt' as const };

    const patch = applyMetadataImport({
      metadata: METADATA,
      selection,
      current: EMPTY_CURRENT,
      target: 'main'
    });

    expect(patch.title).toBe('第1話 出発');
  });

  it('チェックした作者を既存の作者リストの後ろに足す', () => {
    const selection = { ...noneSelected(), creators: [true, true] };

    const patch = applyMetadataImport({
      metadata: METADATA,
      selection,
      current: { creators: [{ id: 7, name: '既存作者', roleId: 'author' }], tags: [] },
      target: 'main'
    });

    expect(patch.creators).toEqual([
      { id: 7, name: '既存作者', roleId: 'author' },
      { id: null, name: '山田太郎', roleId: 'author' },
      { id: null, name: '鈴木花子', roleId: 'illust' }
    ]);
  });

  it('ダイアログで変更したロールを使う', () => {
    const selection = {
      ...noneSelected(),
      creators: [true, false],
      creatorRoles: ['voice', 'illust']
    };

    const patch = applyMetadataImport({
      metadata: METADATA,
      selection,
      current: EMPTY_CURRENT,
      target: 'main'
    });

    expect(patch.creators).toEqual([{ id: null, name: '山田太郎', roleId: 'voice' }]);
  });

  // 同名でも役割が違えば別人扱い（原作者と作画が同じ人の場合など）
  it('同じ名前と役割の作者は二重に足さない', () => {
    const selection = { ...noneSelected(), creators: [true, false] };

    const patch = applyMetadataImport({
      metadata: METADATA,
      selection,
      current: { creators: [{ id: 7, name: '山田太郎', roleId: 'author' }], tags: [] },
      target: 'main'
    });

    expect(patch.creators).toBeUndefined();
  });

  it('選択済みタグを既存タグへ足し、重複は除く', () => {
    const selection = {
      ...noneSelected(),
      tags: [
        { id: 10, name: 'ファンタジー' },
        { id: null, name: '冒険' }
      ]
    };

    const patch = applyMetadataImport({
      metadata: METADATA,
      selection,
      current: { creators: [], tags: [{ id: 10, name: 'ファンタジー' }] },
      target: 'main'
    });

    expect(patch.tags).toEqual([
      { id: 10, name: 'ファンタジー' },
      { id: null, name: '冒険' }
    ]);
  });

  // 音声の代表アーティスト。反映先の欄はページによって変わるので、パッチでは別名で運ぶ
  it('代表者は publisherName とは別のキーで返す', () => {
    const metadata: ExtractedMetadata = {
      source: 'audio',
      primaryCreator: 'サークルA',
      creators: [],
      tagNames: []
    };
    const selection = { ...noneSelected(), primaryCreator: true, creators: [], creatorRoles: [] };

    const patch = applyMetadataImport({
      metadata,
      selection,
      current: EMPTY_CURRENT,
      target: 'main'
    });

    expect(patch).toEqual({ primaryCreatorName: 'サークルA' });
  });

  it('代表者のチェックを外せばパッチに含めない', () => {
    const metadata: ExtractedMetadata = {
      source: 'audio',
      primaryCreator: 'サークルA',
      creators: [],
      tagNames: []
    };
    const selection = { ...noneSelected(), creators: [], creatorRoles: [] };

    const patch = applyMetadataImport({
      metadata,
      selection,
      current: EMPTY_CURRENT,
      target: 'main'
    });

    expect(patch).not.toHaveProperty('primaryCreatorName');
  });

  it('variant スロットには作者とタグだけを当てる', () => {
    const selection = {
      ...noneSelected(),
      title: true,
      publisher: true,
      creators: [true, false],
      tags: [{ id: 10, name: 'ファンタジー' }]
    };

    const patch = applyMetadataImport({
      metadata: METADATA,
      selection,
      current: EMPTY_CURRENT,
      target: 'variant'
    });

    expect(patch).toEqual({
      creators: [{ id: null, name: '山田太郎', roleId: 'author' }],
      tags: [{ id: 10, name: 'ファンタジー' }]
    });
  });

  // variant スロットは作品全体の欄を持たないので、代表者も当てる先が無い
  it('variant スロットには代表者を当てない', () => {
    const metadata: ExtractedMetadata = {
      source: 'audio',
      primaryCreator: 'サークルA',
      creators: [],
      tagNames: []
    };
    const selection = { ...noneSelected(), primaryCreator: true, creators: [], creatorRoles: [] };

    const patch = applyMetadataImport({
      metadata,
      selection,
      current: EMPTY_CURRENT,
      target: 'variant'
    });

    expect(patch).toEqual({});
  });
});

describe('applyMetadataImport - プラン', () => {
  const WITH_PLAN: ExtractedMetadata = {
    source: 'collected',
    primaryCreator: '山田太郎',
    primaryCreatorId: 21,
    creators: [],
    tagNames: [],
    plan: {
      creatorId: 21,
      name: 'スタンダード',
      fee: 500,
      currency: 'JPY',
      requiredFee: { amount: 300, currency: 'JPY' }
    }
  };
  const run = (metadata: ExtractedMetadata, over: Partial<MetadataSelection>) =>
    applyMetadataImport({
      metadata,
      selection: { ...noneSelected(), creators: [], creatorRoles: [], ...over },
      current: EMPTY_CURRENT,
      target: 'main'
    });

  it('作者が候補の作者に確定するときだけプラン名を載せる', () => {
    const patch = run(WITH_PLAN, { plan: true, primaryCreator: true });
    expect(patch.planName).toBe('スタンダード');
    expect(patch.primaryEntity).toEqual({ id: 21, name: '山田太郎' });
  });

  it('作者を取り込まない / 作者の id が引けていない / 別人ならプランは載せない', () => {
    expect(run(WITH_PLAN, { plan: true })).not.toHaveProperty('planName');
    expect(
      run({ ...WITH_PLAN, primaryCreatorId: undefined }, { plan: true, primaryCreator: true })
    ).not.toHaveProperty('planName');
    expect(
      run({ ...WITH_PLAN, primaryCreatorId: 99 }, { plan: true, primaryCreator: true })
    ).not.toHaveProperty('planName');
  });

  it('作者の行を取り込まなくても、フォームの作者が候補の作者ならプランを載せる', () => {
    const apply = (primaryCreatorId: number | null) =>
      applyMetadataImport({
        metadata: WITH_PLAN,
        selection: { ...noneSelected(), plan: true, creators: [], creatorRoles: [] },
        current: { ...EMPTY_CURRENT, primaryCreatorId },
        target: 'main'
      });
    expect(apply(21).planName).toBe('スタンダード');
    expect(apply(99)).not.toHaveProperty('planName');
    expect(apply(null)).not.toHaveProperty('planName');
  });

  it('plan のチェックが外れていれば載せない', () => {
    expect(run(WITH_PLAN, { primaryCreator: true })).not.toHaveProperty('planName');
  });

  it('variant には載せない', () => {
    const patch = applyMetadataImport({
      metadata: WITH_PLAN,
      selection: { ...noneSelected(), plan: true, primaryCreator: true },
      current: EMPTY_CURRENT,
      target: 'variant'
    });
    expect(patch).toEqual({});
  });
});

describe('applyMetadataImport - 採録レーン', () => {
  const COLLECTED: ExtractedMetadata = {
    source: 'collected',
    title: '魔女の旅',
    creators: [
      { name: '山田太郎', sourceRole: '原作', roleId: 'author', creatorId: 21 },
      { name: '謎の人', sourceRole: '謎の表記', roleId: null, creatorId: null }
    ],
    tagNames: [],
    url: 'https://example.test/item/1',
    listPrice: { price: 1200, currency: 'JPY' },
    thumbnailUrl: '/api/inbox/collected/1/thumbnail',
    description: '説明文',
    platformId: 3,
    externalId: 'RJ01'
  };
  const collectedSelection = (over: Partial<MetadataSelection>): MetadataSelection => ({
    ...noneSelected(),
    creators: [false, false],
    creatorRoles: ['author', ''],
    ...over
  });
  const apply = (selection: MetadataSelection, target: 'main' | 'variant' = 'main') =>
    applyMetadataImport({ metadata: COLLECTED, selection, current: EMPTY_CURRENT, target });

  // 役割を選んでいない行は人が確定していないので、チェックが付いていても書かない。
  // 同名がちょうど 1 件で引けた creatorId は id に入る（null は名前だけ渡す既存規約）
  it('未割当（役割 ""）の行はチェックしても落とし、creatorId は id に入れる', () => {
    const patch = apply(collectedSelection({ creators: [true, true] }));
    expect(patch.creators).toEqual([{ id: 21, name: '山田太郎', roleId: 'author' }]);
  });

  it('未割当の行に役割を選べば取り込める', () => {
    const patch = apply(
      collectedSelection({ creators: [false, true], creatorRoles: ['author', 'illust'] })
    );
    expect(patch.creators).toEqual([{ id: null, name: '謎の人', roleId: 'illust' }]);
  });

  it('選んだレーン（URL / 定価 / サムネ / 説明文）をパッチに載せる', () => {
    const patch = apply(
      collectedSelection({ url: true, listPrice: true, thumbnail: true, description: true })
    );
    expect(patch).toMatchObject({
      url: 'https://example.test/item/1',
      listPrice: { price: 1200, currency: 'JPY' },
      thumbnailUrl: '/api/inbox/collected/1/thumbnail',
      description: '説明文'
    });
  });

  it('記事本文は選んだときだけパッチに載せる', () => {
    const withBody = (selection: MetadataSelection) =>
      applyMetadataImport({
        metadata: { ...COLLECTED, articleBody: '本文 ![a](ta:images/1)' },
        selection,
        current: EMPTY_CURRENT,
        target: 'main'
      });
    expect(withBody(collectedSelection({ articleBody: true })).articleBody).toBe(
      '本文 ![a](ta:images/1)'
    );
    expect(withBody(collectedSelection({})).articleBody).toBeUndefined();
    // metadata 側に本文が無ければ選択が ON でも載せない
    expect(apply(collectedSelection({ articleBody: true }))).not.toHaveProperty('articleBody');
  });

  it('外したレーンは載せない', () => {
    const patch = apply(collectedSelection({}));
    expect(patch).not.toHaveProperty('url');
    expect(patch).not.toHaveProperty('listPrice');
    expect(patch).not.toHaveProperty('thumbnailUrl');
    expect(patch).not.toHaveProperty('description');
  });

  // 鍵は作品の同一性そのもので、取り込むなら必ず入る。人が見て直せるよう既存欄へ流す（判断 4-1）
  it('鍵（platformId / externalId）は選択に関係なく必ず載せる', () => {
    const patch = apply(collectedSelection({}));
    expect(patch).toEqual({ platformId: 3, externalId: 'RJ01' });
  });

  it('ファイル由来（鍵無し）のパッチに鍵のキーは現れない', () => {
    const patch = applyMetadataImport({
      metadata: METADATA,
      selection: noneSelected(),
      current: EMPTY_CURRENT,
      target: 'main'
    });
    expect(patch).toEqual({});
  });

  // 差分スロットは作品全体の欄を持たない。鍵を載せると同じ作品の鍵を二重に書く
  it('variant スロットには新レーンも鍵も載せない', () => {
    const patch = apply(
      collectedSelection({ url: true, listPrice: true, thumbnail: true, description: true }),
      'variant'
    );
    expect(patch).toEqual({});
  });
});

describe('applyMetadataImport - 採録の作品形式・レーティング', () => {
  const METADATA_WITH_TERMS: ExtractedMetadata = {
    source: 'collected',
    creators: [],
    tagNames: [],
    workFormat: { name: 'コミック', contentTypeId: 'manga' },
    ageRating: { name: 'R18', maturityRatingId: 'r18' }
  };

  it('選んだレーンだけ contentTypeId / maturityRatingId として載せる', () => {
    const patch = applyMetadataImport({
      metadata: METADATA_WITH_TERMS,
      selection: { ...noneSelected(), contentType: true, maturityRating: true },
      current: EMPTY_CURRENT,
      target: 'main'
    });
    expect(patch).toEqual({ contentTypeId: 'manga', maturityRatingId: 'r18' });
  });

  it('チェックを外せば載せない', () => {
    const patch = applyMetadataImport({
      metadata: METADATA_WITH_TERMS,
      selection: noneSelected(),
      current: EMPTY_CURRENT,
      target: 'main'
    });
    expect(patch).not.toHaveProperty('contentTypeId');
    expect(patch).not.toHaveProperty('maturityRatingId');
  });

  // 対応表に無い（id が null）＝未割当は、チェックが付いていても書かない
  it('未割当（id が null）ならチェックしても載せない', () => {
    const patch = applyMetadataImport({
      metadata: {
        ...METADATA_WITH_TERMS,
        workFormat: { name: '謎の形式', contentTypeId: null },
        ageRating: { name: '謎のレーティング', maturityRatingId: null }
      },
      selection: { ...noneSelected(), contentType: true, maturityRating: true },
      current: EMPTY_CURRENT,
      target: 'main'
    });
    expect(patch).not.toHaveProperty('contentTypeId');
    expect(patch).not.toHaveProperty('maturityRatingId');
  });

  it('variant スロットには当てない', () => {
    const patch = applyMetadataImport({
      metadata: METADATA_WITH_TERMS,
      selection: { ...noneSelected(), contentType: true, maturityRating: true },
      current: EMPTY_CURRENT,
      target: 'variant'
    });
    expect(patch).not.toHaveProperty('contentTypeId');
    expect(patch).not.toHaveProperty('maturityRatingId');
  });

  // 既存の「compatible な形式から選ぶ」ラジオ（buildImportPatch の state.contentTypeId）は
  // applyMetadataImport のあとに重なるので、ユーザーがラジオで選び直していればそちらが勝つ
  it('buildImportPatch 経由でラジオの選び直しが採録の作品形式より後に評価され、勝つ', () => {
    const patch = buildImportPatch({
      metadata: METADATA_WITH_TERMS,
      state: {
        contentTypeId: 'cg',
        selection: { ...noneSelected(), contentType: true, maturityRating: true },
        required: {}
      },
      current: { contentTypeId: 'manga', creators: [], tags: [] },
      target: 'main'
    });
    expect(patch.contentTypeId).toBe('cg');
    expect(patch.maturityRatingId).toBe('r18');
  });

  // ラジオを触っていなければ（state === current）採録の作品形式がそのまま残る
  it('ラジオを触っていなければ採録の作品形式が反映される', () => {
    const patch = buildImportPatch({
      metadata: METADATA_WITH_TERMS,
      state: {
        contentTypeId: 'manga',
        selection: { ...noneSelected(), contentType: true, maturityRating: true },
        required: {}
      },
      current: { contentTypeId: 'manga', creators: [], tags: [] },
      target: 'main'
    });
    expect(patch.contentTypeId).toBe('manga');
  });
});

describe('applyMetadataImport - 引けた id', () => {
  const WITH_IDS: ExtractedMetadata = {
    source: 'collected',
    primaryCreator: 'サークルA',
    primaryCreatorId: 30,
    publisher: 'さんぷる社',
    publisherId: 5,
    creators: [],
    tagNames: []
  };
  const apply = (metadata: ExtractedMetadata, over: Partial<MetadataSelection>) =>
    applyMetadataImport({
      metadata,
      selection: { ...noneSelected(), creators: [], creatorRoles: [], ...over },
      current: EMPTY_CURRENT,
      target: 'main'
    });

  it('出版社を取り込むとき、引けていれば id も載せる', () => {
    expect(apply(WITH_IDS, { publisher: true })).toMatchObject({
      publisherName: 'さんぷる社',
      publisherId: 5
    });
  });

  // 名前だけ渡すと同名別人に化けうる。id が引けていれば既存の primaryEntity（id 付き）で運ぶ
  it('代表者を取り込むとき、引けていれば primaryEntity（id 付き）でも返す', () => {
    expect(apply(WITH_IDS, { primaryCreator: true })).toMatchObject({
      primaryCreatorName: 'サークルA',
      primaryEntity: { id: 30, name: 'サークルA' }
    });
  });

  it('id が無ければ従来どおり名前だけ（publisherId / primaryEntity を載せない）', () => {
    const noIds: ExtractedMetadata = {
      ...WITH_IDS,
      primaryCreatorId: undefined,
      publisherId: undefined
    };
    const patch = apply(noIds, { publisher: true, primaryCreator: true });
    expect(patch).toEqual({ publisherName: 'さんぷる社', primaryCreatorName: 'サークルA' });
  });
});

describe('applyMetadataImport - 代表者の欄が購入の持ち主のページ（primaryEntityKind）', () => {
  const ONLY_PRIMARY: ExtractedMetadata = {
    source: 'collected',
    primaryCreator: '山田',
    // クリエイターとして引いた id。サークル（Publisher）の id ではない
    primaryCreatorId: 21,
    creators: [],
    tagNames: []
  };
  const apply = (
    metadata: ExtractedMetadata,
    over: Partial<MetadataSelection>,
    primaryEntityKind?: 'creator' | 'purchaseOwner'
  ) =>
    applyMetadataImport({
      metadata,
      selection: { ...noneSelected(), creators: [], creatorRoles: [], ...over },
      current: EMPTY_CURRENT,
      target: 'main',
      primaryEntityKind
    });

  it('採録で publisher が無ければ代表者を購入の作者へ id 付きで入れる（サークルへは入れない）', () => {
    expect(apply(ONLY_PRIMARY, { primaryCreator: true }, 'purchaseOwner')).toEqual({
      purchaseAuthor: { id: 21, name: '山田' }
    });
  });

  it('id が引けていなければ purchaseAuthor の id は null', () => {
    const noId: ExtractedMetadata = { ...ONLY_PRIMARY, primaryCreatorId: undefined };
    expect(apply(noId, { primaryCreator: true }, 'purchaseOwner')).toEqual({
      purchaseAuthor: { id: null, name: '山田' }
    });
  });

  it('ファイルからの取り込み（採録でない）は今までどおり名前だけでサークルへ入れる', () => {
    const file: ExtractedMetadata = { ...ONLY_PRIMARY, source: 'audio' };
    // id を持ち込むと、同じ番号の別の Publisher に結ばれる（保存は id をそのまま使う）
    expect(apply(file, { primaryCreator: true }, 'purchaseOwner')).toEqual({
      publisherName: '山田'
    });
  });

  it('publisher も取り込むなら publisher が勝つ（1 行化の規則と同じ）', () => {
    const both: ExtractedMetadata = { ...ONLY_PRIMARY, publisher: 'サークルA', publisherId: 5 };
    expect(apply(both, { primaryCreator: true, publisher: true }, 'purchaseOwner')).toEqual({
      publisherName: 'サークルA',
      publisherId: 5
    });
  });

  it('作者の欄のページ（既定）は今までどおり id 付きで運ぶ', () => {
    const expected = { primaryCreatorName: '山田', primaryEntity: { id: 21, name: '山田' } };
    expect(apply(ONLY_PRIMARY, { primaryCreator: true })).toEqual(expected);
    expect(apply(ONLY_PRIMARY, { primaryCreator: true }, 'creator')).toEqual(expected);
  });
});

describe('applyMetadataImport - 購入ページの代表者 1 行化（不変条件）', () => {
  // buildInitialSelection（showPublisher: true）が作る選択状態を実際に適用し、
  // publisherName / primaryCreatorName が同時に patch へ載らないことを固定する
  const CASES: {
    label: string;
    primaryCreator?: string;
    publisher?: string;
    expectedKeys: ('primaryCreatorName' | 'publisherName')[];
  }[] = [
    { label: 'publisher しか無い', publisher: 'さんぷる社', expectedKeys: ['publisherName'] },
    {
      label: 'primaryCreator しか無い',
      primaryCreator: 'サークルA',
      expectedKeys: ['primaryCreatorName']
    },
    {
      label: '両方あるが同値でも publisher 側',
      primaryCreator: 'サークルA',
      publisher: 'サークルA',
      expectedKeys: ['publisherName']
    },
    {
      // 採録では publisher にサークル名、primaryCreator にクレジット 1 人目が入るので publisher を採る
      label: '両方あって異なる',
      primaryCreator: 'あかつきしおん',
      publisher: 'サークルA',
      expectedKeys: ['publisherName']
    }
  ];

  it.each(CASES)('$label', ({ primaryCreator, publisher, expectedKeys }) => {
    const metadata: ExtractedMetadata = {
      source: 'collected',
      primaryCreator,
      publisher,
      creators: [],
      tagNames: []
    };
    const selection = buildInitialSelection(
      metadata,
      { title: '', primaryCreatorName: '', seriesName: '', volNumber: '', releaseDate: '' },
      { autoTitle: '', knownTags: [], showPublisher: true }
    );

    const patch = applyMetadataImport({
      metadata,
      selection,
      current: EMPTY_CURRENT,
      target: 'main'
    });

    const presentKeys = (['primaryCreatorName', 'publisherName'] as const).filter(
      (key) => patch[key] !== undefined
    );
    expect(presentKeys).toEqual(expectedKeys);
  });
});

// 定期購読 / SNS は単一の「作者名」が必須項目。取り込んだ作者から代表者を1人選ぶ
describe('pickPrimaryAuthorName', () => {
  it('作者ロールの先頭を選ぶ', () => {
    const name = pickPrimaryAuthorName([
      { id: null, name: '鈴木花子', roleId: 'illust' },
      { id: null, name: '山田太郎', roleId: 'author' },
      { id: null, name: '佐藤次郎', roleId: 'author' }
    ]);

    expect(name).toBe('山田太郎');
  });

  it('作者ロールが無ければ先頭を選ぶ', () => {
    const name = pickPrimaryAuthorName([
      { id: null, name: '鈴木花子', roleId: 'illust' },
      { id: null, name: '田中三郎', roleId: 'music' }
    ]);

    expect(name).toBe('鈴木花子');
  });

  it('空なら undefined', () => {
    expect(pickPrimaryAuthorName([])).toBeUndefined();
  });
});
