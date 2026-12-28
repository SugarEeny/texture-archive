import { describe, it, expect } from 'vitest';
import type { EntitySuggestionItem } from '../services/api/types';
import type { RankedSuggestion } from './entitySuggestions';
import {
  isUsageBoundary,
  rankEntitySuggestions,
  suggestionCount,
  usageBoundaryLabel
} from './entitySuggestions';

/** 候補1件を組み立てる。テスト側で気にしない項目は既定値で埋める */
function person(overrides: Partial<EntitySuggestionItem> & { name: string }): EntitySuggestionItem {
  return {
    id: 1,
    distinguishingText: null,
    iconPath: null,
    imageUrl: null,
    totalCount: 0,
    countsByContentType: {},
    aliases: [],
    ...overrides
  };
}

describe('suggestionCount', () => {
  it("contentTypeId が '' なら総件数を返す", () => {
    const p = person({ name: 'はるた', totalCount: 7, countsByContentType: { manga: 3, cg: 4 } });

    expect(suggestionCount(p, '')).toBe(7);
  });

  it('contentTypeId を指定するとその形式の件数を返す', () => {
    const p = person({ name: 'はるた', totalCount: 7, countsByContentType: { manga: 3, cg: 4 } });

    expect(suggestionCount(p, 'manga')).toBe(3);
  });

  it('実績の無い形式は0を返す', () => {
    // countsByContentType は0件の形式をキーごと持たない
    const p = person({ name: 'はるた', totalCount: 7, countsByContentType: { manga: 3, cg: 4 } });

    expect(suggestionCount(p, 'video')).toBe(0);
  });
});

describe('rankEntitySuggestions', () => {
  it('クエリが空なら全員を総件数の降順で返す', () => {
    const people = [
      person({ id: 1, name: 'あさひ', totalCount: 2 }),
      person({ id: 2, name: 'はるた', totalCount: 9 }),
      person({ id: 3, name: 'ゆうき', totalCount: 5 })
    ];

    const ranked = rankEntitySuggestions(people, { query: '', contentTypeId: '' });

    expect(ranked.map((r) => r.person.name)).toEqual(['はるた', 'ゆうき', 'あさひ']);
    expect(ranked.map((r) => r.count)).toEqual([9, 5, 2]);
  });

  it('作品形式を指定するとその形式の件数順へ並びが入れ替わる', () => {
    // 総件数と形式別件数で順位が逆になる並びを用意し、同じ入力で contentTypeId だけを変える
    const people = [
      person({ id: 1, name: 'あさひ', totalCount: 10, countsByContentType: { manga: 1 } }),
      person({ id: 2, name: 'はるた', totalCount: 3, countsByContentType: { manga: 3 } })
    ];

    const byTotal = rankEntitySuggestions(people, { query: '', contentTypeId: '' });
    const byManga = rankEntitySuggestions(people, { query: '', contentTypeId: 'manga' });

    expect(byTotal.map((r) => r.person.name)).toEqual(['あさひ', 'はるた']);
    expect(byManga.map((r) => r.person.name)).toEqual(['はるた', 'あさひ']);
    expect(byManga.map((r) => r.count)).toEqual([3, 1]);
  });

  it('前方一致の群が部分一致の群より上に来る', () => {
    // 実績0の前方一致が、実績多数の部分一致より上（第1キーがマッチ種別だから）
    const people = [
      person({ id: 1, name: 'あさはる', totalCount: 100 }),
      person({ id: 2, name: 'はるた', totalCount: 0 }),
      person({ id: 3, name: 'ゆうき', totalCount: 50 })
    ];

    const ranked = rankEntitySuggestions(people, { query: 'はる', contentTypeId: '' });

    expect(ranked.map((r) => r.person.name)).toEqual(['はるた', 'あさはる']);
    expect(ranked.map((r) => r.matchKind)).toEqual(['prefix', 'partial']);
  });

  it('同じ群の中は件数降順、同数なら名前順', () => {
    const people = [
      person({ id: 1, name: 'はるな', totalCount: 4 }),
      person({ id: 2, name: 'はるた', totalCount: 4 }),
      person({ id: 3, name: 'はるき', totalCount: 9 })
    ];

    const ranked = rankEntitySuggestions(people, { query: 'はる', contentTypeId: '' });

    expect(ranked.map((r) => r.person.name)).toEqual(['はるき', 'はるた', 'はるな']);
  });

  it('ひらがなクエリでカタカナ名が引ける', () => {
    // kanaMatch の正規化が効いていることの結線確認
    const people = [person({ id: 1, name: 'ハルタユウキ', totalCount: 1 })];

    const ranked = rankEntitySuggestions(people, { query: 'はるた', contentTypeId: '' });

    expect(ranked.map((r) => r.person.name)).toEqual(['ハルタユウキ']);
    expect(ranked[0].matchKind).toBe('prefix');
  });

  it('実績0の人も結果に残る（末尾へ落ちるだけ）', () => {
    const people = [
      person({ id: 1, name: 'はるた', totalCount: 0, countsByContentType: {} }),
      person({ id: 2, name: 'はるき', totalCount: 5, countsByContentType: { manga: 5 } })
    ];

    const ranked = rankEntitySuggestions(people, { query: 'はる', contentTypeId: 'manga' });

    expect(ranked.map((r) => r.person.name)).toEqual(['はるき', 'はるた']);
    expect(ranked.map((r) => r.count)).toEqual([5, 0]);
  });

  it('excludeIds の id は結果から除外される', () => {
    const people = [
      person({ id: 1, name: 'はるた', totalCount: 9 }),
      person({ id: 2, name: 'はるき', totalCount: 5 })
    ];

    const ranked = rankEntitySuggestions(people, {
      query: '',
      contentTypeId: '',
      excludeIds: new Set([1])
    });

    expect(ranked.map((r) => r.person.name)).toEqual(['はるき']);
  });

  it('名前が一致しなくても別名が前方一致すれば候補に入り、matchedAlias を返す', () => {
    const people = [person({ id: 1, name: 'やまだたろう', aliases: ['はるた'] })];

    const ranked = rankEntitySuggestions(people, { query: 'はる', contentTypeId: '' });

    expect(ranked.map((r) => r.person.name)).toEqual(['やまだたろう']);
    expect(ranked[0].matchKind).toBe('prefix');
    expect(ranked[0].matchedAlias).toBe('はるた');
  });

  it('名前が一致しなくても別名が部分一致すれば partial として候補に入る', () => {
    const people = [person({ id: 1, name: 'やまだたろう', aliases: ['あさはる'] })];

    const ranked = rankEntitySuggestions(people, { query: 'はる', contentTypeId: '' });

    expect(ranked.map((r) => r.person.name)).toEqual(['やまだたろう']);
    expect(ranked[0].matchKind).toBe('partial');
    expect(ranked[0].matchedAlias).toBe('あさはる');
  });

  it('名前も別名も同じ精度で一致するときは名前を優先し、matchedAlias を付けない', () => {
    // 別名の方が精度で勝らない限り、既に名前自体が当たっているので別名由来を名乗らない
    const people = [person({ id: 1, name: 'はるた', aliases: ['はるき'] })];

    const ranked = rankEntitySuggestions(people, { query: 'はる', contentTypeId: '' });

    expect(ranked[0].matchKind).toBe('prefix');
    expect(ranked[0].matchedAlias).toBeUndefined();
  });

  it('名前が部分一致でも別名が前方一致なら、精度の高い別名側を採用する', () => {
    // 本名一致より別名一致を優先するのではなく、マッチ種別（前方>部分）が第1キーのまま
    const people = [person({ id: 1, name: 'あさはるこ', aliases: ['はるこ'] })];

    const ranked = rankEntitySuggestions(people, { query: 'はる', contentTypeId: '' });

    expect(ranked[0].matchKind).toBe('prefix');
    expect(ranked[0].matchedAlias).toBe('はるこ');
  });

  it('複数の別名があれば、最も精度の高い一致（前方一致）を選ぶ', () => {
    const people = [person({ id: 1, name: '本名', aliases: ['あさはる', 'はるこ'] })];

    const ranked = rankEntitySuggestions(people, { query: 'はる', contentTypeId: '' });

    expect(ranked[0].matchKind).toBe('prefix');
    expect(ranked[0].matchedAlias).toBe('はるこ');
  });

  it('ひらがなクエリでカタカナの別名も引ける（kanaMatch が別名にも効く）', () => {
    const people = [person({ id: 1, name: '本名', aliases: ['ハルコ'] })];

    const ranked = rankEntitySuggestions(people, { query: 'はるこ', contentTypeId: '' });

    expect(ranked[0].matchKind).toBe('prefix');
    expect(ranked[0].matchedAlias).toBe('ハルコ');
  });

  it('名前も別名も一致しなければ結果から除外される', () => {
    const people = [person({ id: 1, name: 'ぜんぜん違う', aliases: ['まったく違う'] })];

    const ranked = rankEntitySuggestions(people, { query: 'はる', contentTypeId: '' });

    expect(ranked).toEqual([]);
  });

  it('limit は並べ替えた後に効く（上位が切り捨てられない）', () => {
    // 最上位を入力配列の末尾に置く。切ってから並べると 'はるた' が落ちる
    const people = [
      person({ id: 1, name: 'あさひ', totalCount: 1 }),
      person({ id: 2, name: 'いずみ', totalCount: 2 }),
      person({ id: 3, name: 'はるた', totalCount: 9 })
    ];

    const ranked = rankEntitySuggestions(people, { query: '', contentTypeId: '', limit: 2 });

    expect(ranked.map((r) => r.person.name)).toEqual(['はるた', 'いずみ']);
  });
});

describe('isUsageBoundary', () => {
  /** 判定に使うのは count だけなので、person は最小構成で足りる */
  function ranked(count: number): RankedSuggestion {
    return { person: person({ name: 'だれか' }), count, matchKind: 'prefix' };
  }

  it('実績あり → 実績なし の境目だけ true', () => {
    expect(isUsageBoundary(ranked(3), ranked(0))).toBe(true);
  });

  it('先頭（prev が undefined）は true にしない', () => {
    expect(isUsageBoundary(undefined, ranked(0))).toBe(false);
  });

  it('実績なし → 実績なし は false（区切り線は1本だけ）', () => {
    expect(isUsageBoundary(ranked(0), ranked(0))).toBe(false);
  });

  it('実績あり → 実績あり は false', () => {
    expect(isUsageBoundary(ranked(5), ranked(1))).toBe(false);
  });
});

describe('usageBoundaryLabel', () => {
  const contentTypes = [
    { id: 'manga', name: '漫画' },
    { id: 'video', name: '動画' }
  ];

  it('作品形式が選ばれていればその名前で見出しを作る', () => {
    expect(usageBoundaryLabel('manga', contentTypes)).toBe('漫画での実績なし');
  });

  it('作品形式が未選択なら形式を名乗らない', () => {
    expect(usageBoundaryLabel('', contentTypes)).toBe('実績なし');
  });

  it('マスタに無い id なら形式を名乗らない', () => {
    expect(usageBoundaryLabel('unknown', contentTypes)).toBe('実績なし');
  });
});

describe('rankEntitySuggestions: 読み（nameReading）', () => {
  const rank = (people: EntitySuggestionItem[], query: string) =>
    rankEntitySuggestions(people, { query, contentTypeId: '' });

  it('読み「カナ」の行が「かな」で前方一致になる', () => {
    const result = rank([person({ name: '甲出版', nameReading: 'カナシュッパン' })], 'かな');

    expect(result).toHaveLength(1);
    expect(result[0].matchKind).toBe('prefix');
  });

  it('読みで当たったときは matchedAlias が無い', () => {
    const result = rank([person({ name: '甲出版', nameReading: 'カナシュッパン' })], 'かな');

    expect(result[0].matchedAlias).toBeUndefined();
  });

  it('名前が部分一致・読みが前方一致・別名が前方一致のとき別名を補足しない', () => {
    const result = rank(
      [person({ name: '甲かな出版', nameReading: 'かなしゅっぱん', aliases: ['かなの旧名'] })],
      'かな'
    );

    expect(result[0].matchKind).toBe('prefix');
    expect(result[0].matchedAlias).toBeUndefined();
  });

  it('読みが外れ名前が部分一致で別名が前方一致なら従来どおり別名を補足する', () => {
    const result = rank(
      [person({ name: '甲かな出版', nameReading: 'こうしゅっぱん', aliases: ['かなの旧名'] })],
      'かな'
    );

    expect(result[0].matchedAlias).toBe('かなの旧名');
  });

  it('読みが null / 未指定なら従来どおり名前だけで判定する', () => {
    expect(rank([person({ name: '甲出版', nameReading: null })], 'かな')).toEqual([]);
    expect(rank([person({ name: '甲出版' })], 'かな')).toEqual([]);
  });
});
