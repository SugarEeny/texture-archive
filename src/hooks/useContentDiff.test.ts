import { describe, it, expect } from 'vitest';
import { computeContentDiff, pickDiffMasterNames, type ContentDiffInput } from './useContentDiff';

const base: ContentDiffInput = {
  initialValues: {
    title: 'タイトル',
    contentTypeId: 'manga',
    maturityRatingId: 'pg13',
    platformId: 1,
    releaseDate: '2024-01-01 00:00',
    score: 3,
    volNumber: '1',
    externalId: 'AB123456',
    url: 'https://example.com/work',
    description: '紹介文',
    publisherName: 'サークルA',
    seriesName: 'シリーズA',
    tags: [{ id: 1, name: 'タグA' }],
    creators: [{ id: 1, name: '作者A', roleId: 'author' }]
  },
  currentValues: {
    title: 'タイトル',
    contentTypeId: 'manga',
    maturityRatingId: 'pg13',
    platformId: 1,
    releaseDate: '2024-01-01 00:00',
    score: 3,
    volNumber: '1',
    externalId: 'AB123456',
    url: 'https://example.com/work',
    description: '紹介文',
    publisherName: 'サークルA',
    seriesName: 'シリーズA',
    tags: [{ id: 1, name: 'タグA' }],
    creators: [{ id: 1, name: '作者A', roleId: 'author' }]
  },
  variantsToDelete: [],
  newVariantsCount: 0,
  fieldLabels: {
    title: 'タイトル',
    contentTypeId: '作品形式',
    maturityRatingId: 'レーティング',
    platformId: 'プラットフォーム',
    releaseDate: 'リリース日',
    score: '評価',
    volNumber: '巻数',
    externalId: '外部作品ID',
    url: '商品ページ URL',
    description: '紹介文',
    publisherName: 'サークル / パブリッシャー',
    seriesName: 'シリーズ'
  }
};

describe('computeContentDiff', () => {
  it('紹介文の変更は全文で比べ、確認画面には切り詰めて出す', () => {
    const head = 'あ'.repeat(40);
    const diff = computeContentDiff({
      ...base,
      initialValues: { ...base.initialValues, description: `${head}前` },
      currentValues: { ...base.currentValues, description: `${head}後` }
    });
    expect(diff.hasAnyChanges).toBe(true);
    expect(diff.changedFields).toEqual([
      { key: 'description', label: '紹介文', oldValue: `${head}…`, newValue: `${head}…` }
    ]);
  });

  it('時刻なしの日付がそのまま現在値でも変更扱いにならない（00:00 付きに化けない）', () => {
    const diff = computeContentDiff({
      ...base,
      initialValues: { ...base.initialValues, releaseDate: '2024-01-01' },
      currentValues: { ...base.currentValues, releaseDate: '2024-01-01' }
    });
    expect(diff.changedFields).toHaveLength(0);
  });

  it('変更なしのとき全て空を返す', () => {
    const diff = computeContentDiff(base);
    expect(diff.changedFields).toHaveLength(0);
    expect(diff.tagsAdded).toHaveLength(0);
    expect(diff.tagsRemoved).toHaveLength(0);
    expect(diff.creatorsAdded).toHaveLength(0);
    expect(diff.creatorsRemoved).toHaveLength(0);
    expect(diff.hasDestructiveChanges).toBe(false);
    expect(diff.hasAnyChanges).toBe(false);
  });

  it('externalId 変更を検出する', () => {
    const diff = computeContentDiff({
      ...base,
      currentValues: { ...base.currentValues, externalId: 'RJ999' }
    });
    expect(diff.changedFields).toContainEqual({
      key: 'externalId',
      label: '外部作品ID',
      oldValue: 'AB123456',
      newValue: 'RJ999'
    });
    expect(diff.hasAnyChanges).toBe(true);
  });

  it('url 変更を検出する', () => {
    const diff = computeContentDiff({
      ...base,
      currentValues: { ...base.currentValues, url: 'https://example.com/other' }
    });
    expect(diff.changedFields).toContainEqual({
      key: 'url',
      label: '商品ページ URL',
      oldValue: 'https://example.com/work',
      newValue: 'https://example.com/other'
    });
  });

  it('タイトル変更を検出する', () => {
    const diff = computeContentDiff({
      ...base,
      currentValues: { ...base.currentValues, title: '新しいタイトル' }
    });
    expect(diff.changedFields).toEqual([
      { key: 'title', label: 'タイトル', oldValue: 'タイトル', newValue: '新しいタイトル' }
    ]);
    expect(diff.hasAnyChanges).toBe(true);
  });

  it('作品形式変更を検出する', () => {
    const diff = computeContentDiff({
      ...base,
      currentValues: { ...base.currentValues, contentTypeId: 'cg' }
    });
    expect(diff.changedFields[0].label).toBe('作品形式');
    expect(diff.changedFields[0].oldValue).toBe('manga');
    expect(diff.changedFields[0].newValue).toBe('cg');
  });

  it('score が null → 数値変更を検出する', () => {
    const diff = computeContentDiff({
      ...base,
      initialValues: { ...base.initialValues, score: null },
      currentValues: { ...base.currentValues, score: 4 }
    });
    expect(diff.changedFields[0].label).toBe('評価');
    expect(diff.changedFields[0].oldValue).toBe('未評価');
    expect(diff.changedFields[0].newValue).toBe('4');
  });

  // Content.score の既定値が 0 で、統計も 0 を未評価として数える
  it('score 0 は未評価として出す', () => {
    const diff = computeContentDiff({
      ...base,
      initialValues: { ...base.initialValues, score: 0 },
      currentValues: { ...base.currentValues, score: 4 }
    });
    expect(diff.changedFields[0].oldValue).toBe('未評価');
  });

  it('score 0 → null（どちらも未評価）は変更に数えない', () => {
    const diff = computeContentDiff({
      ...base,
      initialValues: { ...base.initialValues, score: 0 },
      currentValues: { ...base.currentValues, score: null }
    });
    expect(diff.changedFields.find((f) => f.key === 'score')).toBeUndefined();
  });

  it('platformId が空 → 数値に変更を検出する', () => {
    const diff = computeContentDiff({
      ...base,
      initialValues: { ...base.initialValues, platformId: '' },
      currentValues: { ...base.currentValues, platformId: 2 }
    });
    expect(diff.changedFields[0].label).toBe('プラットフォーム');
  });

  it('タグ追加を検出する', () => {
    const diff = computeContentDiff({
      ...base,
      currentValues: {
        ...base.currentValues,
        tags: [...base.currentValues.tags, { id: 2, name: 'タグB' }]
      }
    });
    expect(diff.tagsAdded).toEqual(['タグB']);
    expect(diff.tagsRemoved).toHaveLength(0);
    expect(diff.hasAnyChanges).toBe(true);
  });

  it('タグ削除を検出する', () => {
    const diff = computeContentDiff({
      ...base,
      currentValues: { ...base.currentValues, tags: [] }
    });
    expect(diff.tagsRemoved).toEqual(['タグA']);
    expect(diff.tagsAdded).toHaveLength(0);
  });

  it('クリエイター追加を検出する', () => {
    const diff = computeContentDiff({
      ...base,
      currentValues: {
        ...base.currentValues,
        creators: [...base.currentValues.creators, { id: 2, name: '作者B', roleId: 'illustrator' }]
      }
    });
    expect(diff.creatorsAdded).toEqual([{ id: 2, name: '作者B' }]);
    expect(diff.hasAnyChanges).toBe(true);
  });

  it('クリエイター削除を検出する', () => {
    const diff = computeContentDiff({
      ...base,
      currentValues: { ...base.currentValues, creators: [] }
    });
    expect(diff.creatorsRemoved).toEqual([{ id: 1, name: '作者A' }]);
  });

  it('バリアント削除があるとき hasDestructiveChanges が true', () => {
    const diff = computeContentDiff({
      ...base,
      variantsToDelete: [{ contentId: 10, label: 'DLC1' }]
    });
    expect(diff.hasDestructiveChanges).toBe(true);
    expect(diff.variantsToDelete).toEqual([{ contentId: 10, label: 'DLC1' }]);
    expect(diff.hasAnyChanges).toBe(true);
  });

  it('新規バリアント追加を検出する', () => {
    const diff = computeContentDiff({ ...base, newVariantsCount: 2 });
    expect(diff.newVariantsCount).toBe(2);
    expect(diff.hasAnyChanges).toBe(true);
  });

  it('複数フィールド変更をまとめて返す', () => {
    const diff = computeContentDiff({
      ...base,
      currentValues: {
        ...base.currentValues,
        title: '新タイトル',
        seriesName: '新シリーズ'
      }
    });
    expect(diff.changedFields).toHaveLength(2);
  });

  it('thumbnailModified=true のとき hasAnyChanges が true かつ hasThumbnailChanges が true', () => {
    const diff = computeContentDiff({ ...base, thumbnailModified: true });
    expect(diff.hasAnyChanges).toBe(true);
    expect(diff.hasThumbnailChanges).toBe(true);
  });

  it('thumbnailModified=false のとき hasAnyChanges に影響しない', () => {
    const diff = computeContentDiff({ ...base, thumbnailModified: false });
    expect(diff.hasAnyChanges).toBe(false);
    expect(diff.hasThumbnailChanges).toBe(false);
  });

  it('hasSlotLabelChanges=true のとき hasAnyChanges が true', () => {
    const diff = computeContentDiff({ ...base, hasSlotLabelChanges: true });
    expect(diff.hasAnyChanges).toBe(true);
    expect(diff.hasSlotLabelChanges).toBe(true);
  });

  it('hasVariantMetaChanges=true のとき hasAnyChanges が true', () => {
    const diff = computeContentDiff({ ...base, hasVariantMetaChanges: true });
    expect(diff.hasAnyChanges).toBe(true);
    expect(diff.hasVariantMetaChanges).toBe(true);
  });

  // 巻数差分
  it('巻数変更を検出する', () => {
    const diff = computeContentDiff({
      ...base,
      currentValues: { ...base.currentValues, volNumber: '2' }
    });
    expect(diff.changedFields).toHaveLength(1);
    expect(diff.changedFields[0].label).toBe('巻数');
    expect(diff.changedFields[0].oldValue).toBe('1');
    expect(diff.changedFields[0].newValue).toBe('2');
    expect(diff.hasAnyChanges).toBe(true);
  });

  it('巻数未変更では検出しない', () => {
    const diff = computeContentDiff(base);
    const volField = diff.changedFields.find((f) => f.label === '巻数');
    expect(volField).toBeUndefined();
  });

  // variantDiffs パススルー
  it('variantDiffs を渡すと diff に含まれる', () => {
    const vd = [
      {
        key: 'variant_1',
        label: 'v1',
        isNew: false,
        fileAddedCount: 1,
        contentTypeChanged: false,
        maturityChanged: false,
        scoreChanged: false,
        thumbnailChanged: false,
        thumbnailUrl: null,
        contentTypeId: null,
        creatorsAdded: [],
        creatorsRemoved: [],
        tagsAdded: [],
        tagsRemoved: []
      }
    ];
    const diff = computeContentDiff({ ...base, variantDiffs: vd });
    expect(diff.variantDiffs).toEqual(vd);
  });

  it('variantDiffs 未指定のとき空配列', () => {
    const diff = computeContentDiff(base);
    expect(diff.variantDiffs).toEqual([]);
  });
});

describe('computeContentDiff: マスタ名の表示', () => {
  const masterNames = {
    platforms: [
      { id: '1', name: 'FANZA' },
      { id: '2', name: 'DLsite' }
    ],
    contentTypes: [{ id: 'manga', name: 'マンガ' }],
    maturityRatings: [{ id: 'r18', name: 'R18' }]
  };
  const run = (
    iv: Partial<ContentDiffInput['initialValues']>,
    cv: Partial<ContentDiffInput['currentValues']>,
    names: ContentDiffInput['masterNames'] | null = masterNames
  ) =>
    computeContentDiff({
      ...base,
      masterNames: names ?? undefined,
      initialValues: { ...base.initialValues, ...iv },
      currentValues: { ...base.currentValues, ...cv }
    }).changedFields;

  it('プラットフォーム ID を名前で出す', () => {
    expect(run({ platformId: 1 }, { platformId: 2 })).toEqual([
      { key: 'platformId', label: 'プラットフォーム', oldValue: 'FANZA', newValue: 'DLsite' }
    ]);
  });

  it('マスタに無い ID は ID のまま出す', () => {
    expect(run({ platformId: 1 }, { platformId: 99 })[0]).toMatchObject({
      oldValue: 'FANZA',
      newValue: '99'
    });
  });

  it('空は「未設定」と出す', () => {
    expect(run({ platformId: 1 }, { platformId: '' })[0].newValue).toBe('未設定');
    expect(run({ contentTypeId: 'manga' }, { contentTypeId: '' })[0].newValue).toBe('未設定');
  });

  it('作品形式・レーティングも名前で出す', () => {
    expect(run({ contentTypeId: 'manga' }, { contentTypeId: 'cg' })).toEqual([
      { key: 'contentTypeId', label: '作品形式', oldValue: 'マンガ', newValue: 'cg' }
    ]);
    expect(run({ maturityRatingId: 'pg13' }, { maturityRatingId: 'r18' })).toEqual([
      { key: 'maturityRatingId', label: 'レーティング', oldValue: 'pg13', newValue: 'R18' }
    ]);
  });

  it('masterNames 無しは従来どおり ID のまま', () => {
    expect(run({ platformId: 1 }, { platformId: 2 }, null)[0]).toMatchObject({
      oldValue: '1',
      newValue: '2'
    });
    expect(run({ platformId: 1 }, { platformId: '' }, null)[0].newValue).toBe('未設定');
  });
});

describe('computeContentDiff: 項目キーとエンティティ参照', () => {
  const changed = (iv: object, cv: object) =>
    computeContentDiff({
      ...base,
      initialValues: { ...base.initialValues, ...iv },
      currentValues: { ...base.currentValues, ...cv }
    }).changedFields;

  it('各項目の行に key が付く', () => {
    const rows = changed(
      {},
      {
        title: 'b',
        contentTypeId: 'cg',
        maturityRatingId: 'r18',
        platformId: 2,
        releaseDate: '2025-01-01',
        score: 5,
        volNumber: '2',
        externalId: 'X',
        url: 'u',
        description: 'd',
        publisherName: 'p',
        seriesName: 's'
      }
    );
    expect(rows.map((r) => r.key).sort()).toEqual(
      [
        'title',
        'contentTypeId',
        'maturityRatingId',
        'platformId',
        'releaseDate',
        'score',
        'volNumber',
        'externalId',
        'url',
        'description',
        'publisherName',
        'seriesName'
      ].sort()
    );
  });

  it('出版社が変わると新旧の参照が付き、サークルから作者へは kind が変わる', () => {
    const rows = changed(
      {
        publisherName: 'サークル『X』',
        ownerRef: { kind: 'publishers', id: 3, name: 'X' }
      },
      { publisherName: '作者『Y』', ownerRef: { kind: 'creators', id: null, name: 'Y' } }
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].oldRef).toEqual({ kind: 'publishers', id: 3, name: 'X' });
    expect(rows[0].newRef).toEqual({ kind: 'creators', id: null, name: 'Y' });
  });

  it('値が空の側には参照を付けず、他の行にも付けない', () => {
    const rows = changed(
      { publisherName: 'X', ownerRef: { kind: 'creators', id: 1, name: 'X' } },
      { publisherName: '', ownerRef: { kind: 'creators', id: null, name: '' }, title: 'b' }
    );
    const owner = rows.find((r) => r.key === 'publisherName');
    expect(owner?.oldRef).toEqual({ kind: 'creators', id: 1, name: 'X' });
    expect(owner?.newRef).toBeUndefined();
    expect(rows.find((r) => r.key === 'title')?.oldRef).toBeUndefined();
  });

  it('クリエイターの id が保たれ、id が無ければ null', () => {
    const diff = computeContentDiff({
      ...base,
      currentValues: {
        ...base.currentValues,
        creators: [{ id: null, name: '新人', roleId: 'author' }]
      }
    });
    expect(diff.creatorsAdded).toEqual([{ id: null, name: '新人' }]);
    expect(diff.creatorsRemoved).toEqual([{ id: 1, name: '作者A' }]);
  });
});

describe('pickDiffMasterNames', () => {
  it('id と name だけに絞る', () => {
    const master = {
      platforms: [{ id: '1', name: 'A', type: 'purchase', iconPath: 'x' }],
      contentTypes: [{ id: 'manga', name: 'マンガ' }],
      maturityRatings: [{ id: 'all', name: '全年齢' }]
    };
    expect(pickDiffMasterNames(master)).toEqual({
      platforms: [{ id: '1', name: 'A' }],
      contentTypes: [{ id: 'manga', name: 'マンガ' }],
      maturityRatings: [{ id: 'all', name: '全年齢' }]
    });
  });
});

describe('computeContentDiff: hasRebuildChanges', () => {
  it('渡された値をそのまま返す', () => {
    const diff = computeContentDiff({ ...base, hasFileChanges: true, hasRebuildChanges: false });
    expect(diff.hasFileChanges).toBe(true);
    expect(diff.hasRebuildChanges).toBe(false);
  });

  it('渡されなければ hasFileChanges と同じ（従来どおり）', () => {
    expect(computeContentDiff({ ...base, hasFileChanges: true }).hasRebuildChanges).toBe(true);
    expect(computeContentDiff(base).hasRebuildChanges).toBe(false);
  });
});
