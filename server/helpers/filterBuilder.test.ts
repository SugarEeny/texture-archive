// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  buildContentTypeFilter,
  buildMaturityRatingFilter,
  buildPlatformFilter,
  buildTagFilter,
  buildProgressFilter,
  buildDateRangeFilter,
  buildScoreFilter,
  buildPriceFilter,
  buildDeletedFilter,
  buildSearchFilter,
  buildScopeFilter,
  buildListFilter,
  buildContentsWhere
} from './filterBuilder';

describe('buildContentTypeFilter', () => {
  it('空配列は undefined を返す', () => {
    expect(buildContentTypeFilter([])).toBeUndefined();
  });

  it('1件は contentTypeId: { in: [...] }', () => {
    expect(buildContentTypeFilter(['manga'])).toEqual({ contentTypeId: { in: ['manga'] } });
  });

  it('複数件は contentTypeId: { in: [...] }', () => {
    expect(buildContentTypeFilter(['manga', 'game'])).toEqual({
      contentTypeId: { in: ['manga', 'game'] }
    });
  });
});

describe('buildMaturityRatingFilter', () => {
  it('空配列は undefined を返す', () => {
    expect(buildMaturityRatingFilter([])).toBeUndefined();
  });

  it('1件は maturityRatingId: { in: [...] }', () => {
    expect(buildMaturityRatingFilter(['general'])).toEqual({
      maturityRatingId: { in: ['general'] }
    });
  });

  it('複数件', () => {
    expect(buildMaturityRatingFilter(['general', 'r18'])).toEqual({
      maturityRatingId: { in: ['general', 'r18'] }
    });
  });
});

describe('buildPlatformFilter', () => {
  it('platformTypes/platformIds 共に空は undefined を返す', () => {
    expect(buildPlatformFilter([], [])).toBeUndefined();
  });

  // 種類は作品の詳細行で決まる（サブスク系サイトで買い切りを買った作品も「購入」）
  it('purchase → contentPurchase が存在する作品', () => {
    expect(buildPlatformFilter(['purchase'], [])).toEqual({ contentPurchase: { isNot: null } });
  });

  it('subscription → contentSubscription が存在する作品', () => {
    expect(buildPlatformFilter(['subscription'], [])).toEqual({
      contentSubscription: { isNot: null }
    });
  });

  it('social_media → contentSocialMedia が存在する作品', () => {
    expect(buildPlatformFilter(['social_media'], [])).toEqual({
      contentSocialMedia: { isNot: null }
    });
  });

  it('複数の種類は OR で結合', () => {
    expect(buildPlatformFilter(['purchase', 'subscription'], [])).toEqual({
      OR: [{ contentPurchase: { isNot: null } }, { contentSubscription: { isNot: null } }]
    });
  });

  it('未知の種類だけなら何にも一致しない', () => {
    expect(buildPlatformFilter(['other'], [])).toEqual({ OR: [] });
  });

  it('platformIds のみ指定 → platformId IN', () => {
    expect(buildPlatformFilter([], [1, 2])).toEqual({
      platformId: { in: [1, 2] }
    });
  });

  it('両方指定 → AND で結合', () => {
    const result = buildPlatformFilter(['purchase'], [1]);
    expect(result).toEqual({
      AND: [{ contentPurchase: { isNot: null } }, { platformId: { in: [1] } }]
    });
  });
});

describe('buildTagFilter', () => {
  it('全て空は undefined を返す', () => {
    expect(buildTagFilter([], [], 'or')).toBeUndefined();
  });

  it('includeTags OR: some で tagId IN', () => {
    expect(buildTagFilter([[1], [2]], [], 'or')).toEqual({
      contentTagAssignments: { some: { tagId: { in: [1, 2] } } }
    });
  });

  it('includeTags AND: 各タグごとに some を AND 結合', () => {
    expect(buildTagFilter([[1], [2]], [], 'and')).toEqual({
      AND: [
        { contentTagAssignments: { some: { tagId: 1 } } },
        { contentTagAssignments: { some: { tagId: 2 } } }
      ]
    });
  });

  it('excludeTags のみ: none で tagId IN', () => {
    expect(buildTagFilter([], [[3]], 'or')).toEqual({
      contentTagAssignments: { none: { tagId: { in: [3] } } }
    });
  });

  it('include(OR) + exclude 両方', () => {
    expect(buildTagFilter([[1]], [[3]], 'or')).toEqual({
      AND: [
        { contentTagAssignments: { some: { tagId: { in: [1] } } } },
        { contentTagAssignments: { none: { tagId: { in: [3] } } } }
      ]
    });
  });

  it('include(AND) + exclude 両方', () => {
    expect(buildTagFilter([[1], [2]], [[3]], 'and')).toEqual({
      AND: [
        { contentTagAssignments: { some: { tagId: 1 } } },
        { contentTagAssignments: { some: { tagId: 2 } } },
        { contentTagAssignments: { none: { tagId: { in: [3] } } } }
      ]
    });
  });
});

// タグ統合・分割（TagRedirect）で 1 つの ID が複数タグへ展開された場合の形。
// 「分割前の両方を満たす」意味を保つため 1→N の展開は常にグループ内 AND
describe('buildTagFilter の AND グループ展開', () => {
  it('or モード: グループ間 OR / グループ内 AND になる', () => {
    // tag=12,78 で 12→[34,56] なら (34 AND 56) OR 78
    expect(buildTagFilter([[34, 56], [78]], [], 'or')).toEqual({
      OR: [
        {
          AND: [
            { contentTagAssignments: { some: { tagId: 34 } } },
            { contentTagAssignments: { some: { tagId: 56 } } }
          ]
        },
        { contentTagAssignments: { some: { tagId: 78 } } }
      ]
    });
  });

  it('and モード: グループ構造を無視して全 ID を AND で結ぶ', () => {
    expect(buildTagFilter([[34, 56], [78]], [], 'and')).toEqual({
      AND: [
        { contentTagAssignments: { some: { tagId: 34 } } },
        { contentTagAssignments: { some: { tagId: 56 } } },
        { contentTagAssignments: { some: { tagId: 78 } } }
      ]
    });
  });

  it('and モード: 展開先が重複しても同じ some を二重に積まない', () => {
    expect(
      buildTagFilter(
        [
          [34, 56],
          [34, 78]
        ],
        [],
        'and'
      )
    ).toEqual({
      AND: [
        { contentTagAssignments: { some: { tagId: 34 } } },
        { contentTagAssignments: { some: { tagId: 56 } } },
        { contentTagAssignments: { some: { tagId: 78 } } }
      ]
    });
  });

  // notag=12 で 12→[34,56] は「34 と 56 の両方を持つ作品」だけを除外する。
  // 「34 か 56 のどちらかを持つものを全部除外」にすると元から 34 だけだった作品まで
  // 巻き添えで消えるため狭く効く側に倒す。¬(a ∧ b) ≡ ¬a ∨ ¬b（De Morgan）
  it('exclude のグループは De Morgan で OR + none に展開する', () => {
    expect(buildTagFilter([], [[34, 56]], 'or')).toEqual({
      OR: [
        { contentTagAssignments: { none: { tagId: 34 } } },
        { contentTagAssignments: { none: { tagId: 56 } } }
      ]
    });
  });

  it('exclude は NOT を使わない（Prisma の NOT + 配列の解釈に依存しない）', () => {
    const filter = buildTagFilter([], [[34, 56], [78]], 'or');
    expect(JSON.stringify(filter)).not.toContain('NOT');
  });

  it('exclude の単一 ID グループは 1 節の none に畳み、複数 ID グループと AND で結ぶ', () => {
    expect(buildTagFilter([], [[34, 56], [78]], 'or')).toEqual({
      AND: [
        { contentTagAssignments: { none: { tagId: { in: [78] } } } },
        {
          OR: [
            { contentTagAssignments: { none: { tagId: 34 } } },
            { contentTagAssignments: { none: { tagId: 56 } } }
          ]
        }
      ]
    });
  });

  it('空グループは無視する', () => {
    expect(buildTagFilter([[], [7]], [[]], 'or')).toEqual({
      contentTagAssignments: { some: { tagId: { in: [7] } } }
    });
  });
});

const UID = 'user-1';

describe('buildProgressFilter', () => {
  it('空配列は undefined を返す', () => {
    expect(buildProgressFilter([], UID)).toBeUndefined();
  });

  it('none: 自分の contentProgress が 0件', () => {
    expect(buildProgressFilter(['none'], UID)).toEqual({
      OR: [{ contentProgress: { none: { userId: UID } } }]
    });
  });

  // every はリレーションの**全行**（他ユーザーの進捗を含む）を評価するため、
  // every: { userId, isFinished: true } は他人の行が条件を満たさず常に false になる。
  // 「自分の未読了行が1件も無い」を none で表現する
  it('completed: every を使わず some + none で表す', () => {
    expect(buildProgressFilter(['completed'], UID)).toEqual({
      OR: [
        {
          AND: [
            { contentProgress: { some: { userId: UID } } },
            { contentProgress: { none: { userId: UID, isFinished: false } } }
          ]
        }
      ]
    });
  });

  it('partial: 進行中（自分の progress あり、自分の未完了あり）', () => {
    expect(buildProgressFilter(['partial'], UID)).toEqual({
      OR: [
        {
          AND: [
            { contentProgress: { some: { userId: UID } } },
            { contentProgress: { some: { userId: UID, isFinished: false } } }
          ]
        }
      ]
    });
  });

  it('completed 句に every を含めない（他ユーザーの進捗で false になる回帰の防止）', () => {
    const json = JSON.stringify(buildProgressFilter(['completed', 'partial', 'none'], UID));
    expect(json).not.toContain('every');
  });

  it('複数選択: [none, completed] → OR で結合', () => {
    const result = buildProgressFilter(['none', 'completed'], UID);
    expect(result).toEqual({
      OR: [
        { contentProgress: { none: { userId: UID } } },
        {
          AND: [
            { contentProgress: { some: { userId: UID } } },
            { contentProgress: { none: { userId: UID, isFinished: false } } }
          ]
        }
      ]
    });
  });
});

describe('buildDateRangeFilter', () => {
  it('from/to 共に null は undefined を返す', () => {
    expect(buildDateRangeFilter('releaseDate', null, null)).toBeUndefined();
  });

  it('from のみ', () => {
    expect(buildDateRangeFilter('releaseDate', '2024-01-01', null)).toEqual({
      releaseDate: { gte: new Date('2024-01-01') }
    });
  });

  it('to のみ', () => {
    expect(buildDateRangeFilter('releaseDate', null, '2024-12-31')).toEqual({
      releaseDate: { lte: new Date('2024-12-31') }
    });
  });

  it('from + to 両方', () => {
    expect(buildDateRangeFilter('releaseDate', '2024-01-01', '2024-12-31')).toEqual({
      releaseDate: { gte: new Date('2024-01-01'), lte: new Date('2024-12-31') }
    });
  });

  // to-many リレーションに some を付けないと Prisma が
  // 「Unknown argument `acquiredAt`」で弾き、一覧が 500 になる
  it('priceRecords.acquiredAt（to-many）は some で包む', () => {
    expect(buildDateRangeFilter('priceRecords.acquiredAt', '2024-01-01', null)).toEqual({
      priceRecords: { some: { acquiredAt: { gte: new Date('2024-01-01') } } }
    });
  });

  // from/to を別々の some に分けると「from 以降の行」と「to 以前の行」が
  // 別レコードでも通ってしまう。範囲は1つの some にまとめる
  it('from + to は同じ some にまとめる', () => {
    expect(buildDateRangeFilter('priceRecords.acquiredAt', '2024-01-01', '2024-12-31')).toEqual({
      priceRecords: {
        some: { acquiredAt: { gte: new Date('2024-01-01'), lte: new Date('2024-12-31') } }
      }
    });
  });

  // to-one に some を付けると逆に壊れるので、包むのは to-many だけ
  it('to-one のネスト（contentPurchase.purchaseDate）は some を付けない', () => {
    expect(buildDateRangeFilter('contentPurchase.purchaseDate', '2024-01-01', null)).toEqual({
      contentPurchase: { purchaseDate: { gte: new Date('2024-01-01') } }
    });
  });
});

describe('buildScoreFilter', () => {
  it('min/max/unset すべて未設定は undefined', () => {
    expect(buildScoreFilter(null, null, false)).toBeUndefined();
  });

  it('min のみ設定', () => {
    expect(buildScoreFilter(3, null, false)).toEqual({ score: { gte: 3 } });
  });

  it('max のみ設定', () => {
    expect(buildScoreFilter(null, 4, false)).toEqual({ score: { lte: 4 } });
  });

  it('min + max 設定', () => {
    expect(buildScoreFilter(2, 5, false)).toEqual({ score: { gte: 2, lte: 5 } });
  });

  it('unset=true のみ（min/max なし）はスコアが null のコンテンツのみ', () => {
    expect(buildScoreFilter(null, null, true)).toEqual({ score: null });
  });

  it('min + max + unset=true → OR でスコアあり・なし両方', () => {
    expect(buildScoreFilter(2, 5, true)).toEqual({
      OR: [{ score: { gte: 2, lte: 5 } }, { score: null }]
    });
  });
});

describe('buildPriceFilter', () => {
  it('min/max 両方 null は undefined', () => {
    expect(buildPriceFilter(null, null)).toBeUndefined();
  });

  it('min のみ設定', () => {
    expect(buildPriceFilter(500, null)).toEqual({
      priceRecords: { some: { priceType: 'paid', price: { gte: 500 } } }
    });
  });

  it('max のみ設定', () => {
    expect(buildPriceFilter(null, 2000)).toEqual({
      priceRecords: { some: { priceType: 'paid', price: { lte: 2000 } } }
    });
  });

  it('min + max 設定', () => {
    expect(buildPriceFilter(500, 2000)).toEqual({
      priceRecords: { some: { priceType: 'paid', price: { gte: 500, lte: 2000 } } }
    });
  });
});

describe('buildDeletedFilter', () => {
  it('trash=false は deletedAt: null（通常コンテンツのみ）', () => {
    expect(buildDeletedFilter(false)).toEqual({ deletedAt: null });
  });

  it('trash=true は deletedAt: { not: null }（ゴミ箱のみ）', () => {
    expect(buildDeletedFilter(true)).toEqual({ deletedAt: { not: null } });
  });
});

describe('buildContentsWhere', () => {
  it('resolved.platformIds が query.pid より優先される', () => {
    const where = buildContentsWhere({ pid: '1' }, UID, true, { platformIds: [7] });
    expect(JSON.stringify(where)).toContain('"platformId":{"in":[7]}');
    expect(JSON.stringify(where)).not.toContain('"in":[1]');
  });

  it('resolved.platformIds 未指定なら query.pid を使う', () => {
    const where = buildContentsWhere({ pid: '1' }, UID, true, {});
    expect(JSON.stringify(where)).toContain('"platformId":{"in":[1]}');
  });

  it('空クエリは parentContentId:null + deletedAt:null のみ', () => {
    const where = buildContentsWhere({}, UID);
    expect(where.parentContentId).toBeNull();
    expect(where.deletedAt).toBeNull();
    expect(where.AND).toBeUndefined();
  });

  it('publisherId を数値に変換して contentPurchase に設定する', () => {
    const where = buildContentsWhere({ publisherId: '3' }, UID);
    expect(where.contentPurchase).toEqual({ publisherId: 3 });
  });

  it('ct（コンテンツタイプ）フィルターを適用する', () => {
    const where = buildContentsWhere({ ct: 'manga,game' }, UID);
    expect(where.contentTypeId).toBeDefined();
  });

  it('trash=true は deletedAt: { not: null }', () => {
    const where = buildContentsWhere({ trash: 'true' }, UID);
    expect(where.deletedAt).toEqual({ not: null });
  });

  it('searchQuery がスペース区切りで AND 検索になる', () => {
    const where = buildContentsWhere({ searchQuery: 'foo bar' }, UID);
    expect(where.AND).toHaveLength(2);
    expect((where.AND as object[])[0]).toHaveProperty('OR');
  });

  it('tag/notag/tagMode でタグフィルターが AND に追加される', () => {
    const where = buildContentsWhere({ tag: '1,2', notag: '5', tagMode: 'and' }, UID);
    expect(where.AND).toBeDefined();
  });

  it('smin/smax でスコアフィルターが追加される', () => {
    const where = buildContentsWhere({ smin: '3', smax: '5' }, UID);
    expect((where.AND as object[])?.some((c: object) => JSON.stringify(c).includes('score'))).toBe(
      true
    );
  });

  it('creatorId + creatorRole を渡すと assignment が creatorTypeId で絞られる', () => {
    const where = buildContentsWhere({ creatorId: '3', creatorRole: 'illust' }, UID);
    expect(where.contentCreatorAssignments).toEqual({
      some: { creatorId: 3, creatorTypeId: 'illust' }
    });
    expect(where.OR).toBeUndefined();
  });
});

// TagRedirect の解決結果は list ルートが await して渡す。buildContentsWhere 自体は
// 同期のまま（17 個のフィルタキーを扱う純粋変換を async 汚染しないため）
describe('buildContentsWhere の解決済みタググループ', () => {
  it('tagGroups を渡すと query.tag ではなくそちらで絞る', () => {
    const where = buildContentsWhere({ tag: '12' }, UID, true, { tagGroups: [[34, 56]] });

    expect(where.AND).toContainEqual({
      AND: [
        { contentTagAssignments: { some: { tagId: 34 } } },
        { contentTagAssignments: { some: { tagId: 56 } } }
      ]
    });
    expect(JSON.stringify(where)).not.toContain('12');
  });

  it('notagGroups を渡すと De Morgan 展開が AND に積まれる', () => {
    const where = buildContentsWhere({ notag: '12' }, UID, true, { notagGroups: [[34, 56]] });

    expect(where.AND).toContainEqual({
      OR: [
        { contentTagAssignments: { none: { tagId: 34 } } },
        { contentTagAssignments: { none: { tagId: 56 } } }
      ]
    });
  });

  it('未指定なら query の ID を 1 件ずつのグループへフォールバックする', () => {
    const resolved = buildContentsWhere({ tag: '1,2', tagMode: 'or' }, UID);
    const explicit = buildContentsWhere({ tag: '1,2', tagMode: 'or' }, UID, true, {
      tagGroups: [[1], [2]]
    });

    expect(resolved).toEqual(explicit);
    expect(resolved.AND).toContainEqual({
      contentTagAssignments: { some: { tagId: { in: [1, 2] } } }
    });
  });
});

describe('buildSearchFilter', () => {
  const orOf = (q: string) => (buildSearchFilter(q)?.AND as { OR: object[] }[])[0].OR;
  const expectedOr = (k: string) => [
    { titleKey: { contains: k } },
    { contentPurchase: { publisher: { nameKey: { contains: k } } } },
    { contentPurchase: { publisher: { nameReadingKey: { contains: k } } } },
    { contentPurchase: { publisher: { aliases: { some: { nameKey: { contains: k } } } } } },
    { series: { titleKey: { contains: k } } },
    { series: { aliases: { some: { nameKey: { contains: k } } } } },
    { platform: { nameKey: { contains: k } } },
    { contentTagAssignments: { some: { tag: { titleKey: { contains: k } } } } },
    {
      contentTagAssignments: { some: { tag: { aliases: { some: { nameKey: { contains: k } } } } } }
    },
    { contentCreatorAssignments: { some: { creator: { nameKey: { contains: k } } } } },
    {
      contentCreatorAssignments: {
        some: { creator: { aliases: { some: { nameKey: { contains: k } } } } }
      }
    },
    { contentPurchase: { author: { nameKey: { contains: k } } } },
    { contentPurchase: { author: { aliases: { some: { nameKey: { contains: k } } } } } },
    { contentSubscription: { author: { nameKey: { contains: k } } } },
    { contentSubscription: { author: { aliases: { some: { nameKey: { contains: k } } } } } },
    { contentSocialMedia: { author: { nameKey: { contains: k } } } },
    { contentSocialMedia: { author: { aliases: { some: { nameKey: { contains: k } } } } } }
  ];

  it('空文字は undefined を返す', () => {
    expect(buildSearchFilter('')).toBeUndefined();
  });

  it('空白のみは undefined を返す', () => {
    expect(buildSearchFilter('   ')).toBeUndefined();
  });

  it('単一キーワードで 17 条件すべてがキー列を見る', () => {
    expect(buildSearchFilter('foo')).toEqual({ AND: [{ OR: expectedOr('foo') }] });
    expect(orOf('foo')).toHaveLength(17);
  });

  it('元の列（title / name）での照合は残さない', () => {
    const json = JSON.stringify(orOf('foo'));
    expect(json).not.toMatch(/"(title|name)":/);
  });

  it('カタカナはひらがなのキーになる（サイバー → さいばー）', () => {
    expect(orOf('サイバー')).toEqual(expectedOr('さいばー'));
  });

  it('NFD（結合文字の濁点）入力は NFC に揃えたキーになる', () => {
    const nfc = 'バラード';
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);
    expect(orOf(nfd)).toEqual(expectedOr('ばらーど'));
  });

  it('大文字は小文字化される', () => {
    expect(orOf('FOO')).toEqual(expectedOr('foo'));
  });

  it('複数キーワードを AND で連結し、語ごとにキー化する', () => {
    const result = buildSearchFilter('Foo バー');
    expect(result?.AND).toHaveLength(2);
    expect(result?.AND).toEqual([{ OR: expectedOr('foo') }, { OR: expectedOr('ばー') }]);
  });
});

describe('buildScopeFilter', () => {
  it('両方 undefined は undefined を返す', () => {
    expect(buildScopeFilter(undefined, undefined)).toBeUndefined();
  });

  it('publisherId のみで contentPurchase フィルター', () => {
    expect(buildScopeFilter('5', undefined)).toEqual({
      contentPurchase: { publisherId: 5 }
    });
  });

  it('creatorId のみ（ロール未指定）は assignment・subscription・socialMedia を OR で横断する', () => {
    // creatorTypeId を持たないサブスク/SNS 作品（authorId で直接 Creator を参照）も
    // 「このクリエイターの作品」に含める必要があるため
    expect(buildScopeFilter(undefined, '3')).toEqual({
      OR: [
        { contentCreatorAssignments: { some: { creatorId: 3 } } },
        { contentSubscription: { authorId: 3 } },
        { contentSocialMedia: { authorId: 3 } },
        { contentPurchase: { authorId: 3 } }
      ]
    });
  });

  it('creatorId + creatorRole="author" は assignment を creatorTypeId で絞りつつ subscription・socialMedia も含める', () => {
    // サブスク/SNS はロール概念を持たないため「作者」相当として扱う
    expect(buildScopeFilter(undefined, '3', 'author')).toEqual({
      OR: [
        { contentCreatorAssignments: { some: { creatorId: 3, creatorTypeId: 'author' } } },
        { contentSubscription: { authorId: 3 } },
        { contentSocialMedia: { authorId: 3 } },
        { contentPurchase: { authorId: 3 } }
      ]
    });
  });

  it('creatorId + creatorRole="illust"（author 以外）は assignment のみに限定する', () => {
    // イラスト等の役割はサブスク/SNS 側に対応概念がないため OR に含めない
    expect(buildScopeFilter(undefined, '3', 'illust')).toEqual({
      contentCreatorAssignments: { some: { creatorId: 3, creatorTypeId: 'illust' } }
    });
  });

  it('両方指定で両方のキーを含む', () => {
    const result = buildScopeFilter('5', '3');
    expect(result).toEqual({
      contentPurchase: { publisherId: 5 },
      OR: [
        { contentCreatorAssignments: { some: { creatorId: 3 } } },
        { contentSubscription: { authorId: 3 } },
        { contentSocialMedia: { authorId: 3 } },
        { contentPurchase: { authorId: 3 } }
      ]
    });
  });

  it('seriesId のみで seriesId フィルター（Content 直下フィールド）', () => {
    expect(buildScopeFilter(undefined, undefined, undefined, '9')).toEqual({ seriesId: 9 });
  });

  it('seriesId は publisherId・creatorId と併用できる', () => {
    expect(buildScopeFilter('5', undefined, undefined, '9')).toEqual({
      contentPurchase: { publisherId: 5 },
      seriesId: 9
    });
  });
});

describe('buildContentsWhere の seriesId スコープ', () => {
  it('query.seriesId をスコープとして where に反映する', () => {
    const where = buildContentsWhere({ seriesId: '9' }, UID);
    expect(where).toMatchObject({ seriesId: 9 });
  });
});

describe('buildContentsWhere の購入額サイドチャネル', () => {
  // 金額そのものを返さなくても、pmin/pmax の二分探索で購入額を推測できる。
  // 非 admin では条件自体を無視する
  it('canSeePurchase=false では pmin/pmax を無視する', () => {
    const where = buildContentsWhere({ pmin: '1000', pmax: '2000' }, UID, false);
    expect(JSON.stringify(where)).not.toContain('priceRecords');
  });

  it('canSeePurchase=false では pdfrom/pdto（取得日）も無視する', () => {
    const where = buildContentsWhere({ pdfrom: '2024-01-01', pdto: '2024-12-31' }, UID, false);
    expect(JSON.stringify(where)).not.toContain('acquiredAt');
  });

  // 配線の退行防止。ここが some 無しに戻ると一覧 API が 500 になる
  it('canSeePurchase=true の pdfrom/pdto は some 付きで AND に積まれる（時刻の有無で分けて比べる）', () => {
    const where = buildContentsWhere({ pdfrom: '2024-01-01', pdto: '2024-12-31' }, UID, true);
    expect(where.AND).toContainEqual({
      priceRecords: {
        some: {
          OR: [
            {
              acquiredTimeKnown: false,
              acquiredAt: { gte: new Date('2024-01-01'), lte: new Date('2024-12-31') }
            },
            {
              acquiredTimeKnown: true,
              acquiredAt: { gte: new Date('2024-01-01'), lt: new Date('2025-01-01') }
            }
          ]
        }
      }
    });
  });

  it('canSeePurchase=true では従来どおり効く', () => {
    const where = buildContentsWhere({ pmin: '1000' }, UID, true);
    expect(JSON.stringify(where)).toContain('priceRecords');
  });

  it('省略時は表示扱い（既定は従来動作）', () => {
    const where = buildContentsWhere({ pmin: '1000' }, UID);
    expect(JSON.stringify(where)).toContain('priceRecords');
  });

  it('購入額以外のフィルタは canSeePurchase に影響されない', () => {
    const where = buildContentsWhere({ ct: 'manga', pmin: '1000' }, UID, false);
    expect(where.contentTypeId).toEqual({ in: ['manga'] });
  });
});

describe('buildListFilter', () => {
  it('null は undefined を返す（絞り込みなし）', () => {
    expect(buildListFilter(null)).toBeUndefined();
  });

  // userId で絞ってはいけない: 共有リストを他ユーザーが開いたときに owner が入れた
  // 項目を見せる必要があるため。リスト自体の閲覧可否はルート側で先に判定している
  it('listId のみで some 条件を作る（userId を含めない）', () => {
    const filter = buildListFilter(7);
    expect(filter).toEqual({ contentListItems: { some: { listId: 7 } } });
    expect(JSON.stringify(filter)).not.toContain('userId');
  });

  it('buildContentsWhere は list を AND に積む（where 直下へマージしない）', () => {
    const where = buildContentsWhere({ list: '7' }, UID);
    expect(where.AND).toContainEqual({ contentListItems: { some: { listId: 7 } } });
    expect(where).not.toHaveProperty('contentListItems');
  });

  it('list 未指定なら contentListItems 条件は付かない', () => {
    const where = buildContentsWhere({}, UID);
    expect(JSON.stringify(where)).not.toContain('contentListItems');
  });
});

describe('hideAdultTags（成人向けタグを見られない人）', () => {
  it('含める条件に tag: { adult: false } を重ねる（or / and / グループ）', () => {
    expect(buildTagFilter([[1], [2]], [], 'or', true)).toEqual({
      contentTagAssignments: { some: { tagId: { in: [1, 2] }, tag: { adult: false } } }
    });
    expect(buildTagFilter([[1], [2]], [], 'and', true)).toEqual({
      AND: [
        { contentTagAssignments: { some: { tagId: 1, tag: { adult: false } } } },
        { contentTagAssignments: { some: { tagId: 2, tag: { adult: false } } } }
      ]
    });
    expect(buildTagFilter([[3, 4]], [], 'or', true)).toEqual({
      AND: [
        { contentTagAssignments: { some: { tagId: 3, tag: { adult: false } } } },
        { contentTagAssignments: { some: { tagId: 4, tag: { adult: false } } } }
      ]
    });
  });

  it('除外の none にも重ねる（単一 / グループ）', () => {
    expect(buildTagFilter([], [[5]], 'or', true)).toEqual({
      contentTagAssignments: { none: { tagId: { in: [5] }, tag: { adult: false } } }
    });
    expect(buildTagFilter([], [[5, 6]], 'or', true)).toEqual({
      OR: [
        { contentTagAssignments: { none: { tagId: 5, tag: { adult: false } } } },
        { contentTagAssignments: { none: { tagId: 6, tag: { adult: false } } } }
      ]
    });
  });

  it('既定（見える側）では形が変わらない', () => {
    expect(buildTagFilter([[1]], [[2]], 'or')).toEqual(buildTagFilter([[1]], [[2]], 'or', false));
    expect(JSON.stringify(buildTagFilter([[1]], [], 'or'))).not.toContain('adult');
    expect(JSON.stringify(buildSearchFilter('abc'))).not.toContain('adult');
  });

  it('キーワード検索のタグ節 2 本に adult: false を重ねる', () => {
    const text = JSON.stringify(buildSearchFilter('abc', true));
    expect(text.match(/"adult":false/g)).toHaveLength(2);
  });

  it('buildContentsWhere は resolved.hideAdultTags を読む', () => {
    const hidden = buildContentsWhere({ tag: '1', searchQuery: 'x' }, 'u', true, {
      hideAdultTags: true
    });
    expect(JSON.stringify(hidden).match(/"adult":false/g)).toHaveLength(3);
    expect(JSON.stringify(buildContentsWhere({ tag: '1' }, 'u', true))).not.toContain('adult');
  });
});
