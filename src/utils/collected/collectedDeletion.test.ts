import { describe, expect, it } from 'vitest';
import type { CollectedCounts, CollectedItem } from '../../services/api/inboxApi';
import { makeCollectedResolved } from '../../test-utils/makeCollectedResolved';
import {
  buildCollectedDeleteMessage,
  chunkIds,
  subtractCollectedCounts,
  type CollectedDeleteTarget
} from './collectedDeletion';

function itemOf(overrides: Partial<CollectedItem> = {}): CollectedItem {
  return makeCollectedResolved({ collected: overrides }).collected;
}

describe('subtractCollectedCounts', () => {
  const counts: CollectedCounts = { all: 10, unlinked: 6, linked: 4, broken: 2 };

  it('未紐付け・正常な行を1件引くと all/unlinked だけ減る', () => {
    const removed = [itemOf({ linkedContent: null, missing: [] })];
    expect(subtractCollectedCounts(counts, removed)).toEqual({
      all: 9,
      unlinked: 5,
      linked: 4,
      broken: 2
    });
  });

  it('紐付け済みの行を引くと all/linked が減る', () => {
    const removed = [
      itemOf({ linkedContent: { id: 1, title: 'A', deletedAt: null }, missing: [] })
    ];
    expect(subtractCollectedCounts(counts, removed)).toEqual({
      all: 9,
      unlinked: 6,
      linked: 3,
      broken: 2
    });
  });

  // broken は missing の有無という別軸なので、linked/unlinked の増減とは独立して減る
  it('壊れている行（missing あり）を引くと broken も一緒に減る', () => {
    const removed = [itemOf({ linkedContent: null, missing: ['title'] })];
    expect(subtractCollectedCounts(counts, removed)).toEqual({
      all: 9,
      unlinked: 5,
      linked: 4,
      broken: 1
    });
  });

  // ?broken=true で絞って見ていても、消えた行のぶん linked/unlinked も一緒に減る
  it('壊れていて紐付け済みの行を引くと all/linked/broken が減る', () => {
    const removed = [
      itemOf({ linkedContent: { id: 1, title: 'A', deletedAt: null }, missing: ['title'] })
    ];
    expect(subtractCollectedCounts(counts, removed)).toEqual({
      all: 9,
      unlinked: 6,
      linked: 3,
      broken: 1
    });
  });

  it('複数件まとめて引ける', () => {
    const removed = [
      itemOf({ linkedContent: null, missing: [] }),
      itemOf({ linkedContent: { id: 1, title: 'A', deletedAt: null }, missing: [] })
    ];
    expect(subtractCollectedCounts(counts, removed)).toEqual({
      all: 8,
      unlinked: 5,
      linked: 3,
      broken: 2
    });
  });

  it('0 を下回らない', () => {
    const small: CollectedCounts = { all: 1, unlinked: 1, linked: 0, broken: 0 };
    const removed = [
      itemOf({ linkedContent: null, missing: [] }),
      itemOf({ linkedContent: null, missing: [] })
    ];
    expect(subtractCollectedCounts(small, removed)).toEqual({
      all: 0,
      unlinked: 0,
      linked: 0,
      broken: 0
    });
  });

  it('空配列なら変化しない', () => {
    expect(subtractCollectedCounts(counts, [])).toEqual(counts);
  });
});

describe('chunkIds', () => {
  it('サイズちょうどに割り切れるなら余りが出ない', () => {
    expect(chunkIds([1, 2, 3, 4], 2)).toEqual([
      [1, 2],
      [3, 4]
    ]);
  });

  it('割り切れなければ最後の組が短くなる', () => {
    expect(chunkIds([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it('サイズ以下なら1組だけ', () => {
    expect(chunkIds([1, 2], 500)).toEqual([[1, 2]]);
  });

  it('空配列なら空配列', () => {
    expect(chunkIds([], 500)).toEqual([]);
  });
});

describe('buildCollectedDeleteMessage', () => {
  describe('single', () => {
    const base = { kind: 'single' as const, title: '魔女の書斎', keyLabel: 'サイトA / RJ01' };

    it('未紐付け・購入なしなら警告枠なしで戻ってきます注記が付く', () => {
      const target: CollectedDeleteTarget = {
        ...base,
        purchase: null,
        purchaseUnknown: false
      };
      expect(buildCollectedDeleteMessage(target)).toEqual({
        heading: '採録を削除しますか？',
        body: [
          '「魔女の書斎」を削除します。',
          '拡張が同じ商品ページをまた採録すると、この行は戻ってきます。'
        ],
        warning: null
      });
    });

    // 紐付いているだけの採録を消しても、作品側は鍵も価格記録も変わらない。
    // 失われるものが無いので警告は出さない（出すと「何が危ないのか」が薄まる）
    it('購入が無ければ紐付け済みでも警告枠を出さない', () => {
      const target: CollectedDeleteTarget = {
        ...base,
        purchase: null,
        purchaseUnknown: false
      };
      expect(buildCollectedDeleteMessage(target).warning).toBeNull();
    });

    it('取り込み済みの購入なら金額と「取り込み済み」の印の両方を言う', () => {
      const target: CollectedDeleteTarget = {
        ...base,
        purchase: { purchasedAt: '2026/09/01 10:00', amount: '1,320 JPY', imported: true },
        purchaseUnknown: false
      };
      expect(buildCollectedDeleteMessage(target)).toEqual({
        heading: '採録を削除しますか？',
        body: ['「魔女の書斎」を削除します。'],
        warning: [
          '買った事実（2026/09/01 10:00 · 1,320 JPY）と「取り込み済み」の印も一緒に消えます。',
          '作品側の鍵（サイトA / RJ01）と価格記録は消えません。'
        ]
      });
    });

    // 印（priceRecordId）は取り込んだ行にしか付かない。未取り込みで「印も消えます」は嘘になる
    it('未取り込みの購入では「取り込み済み」の印に触れない', () => {
      const target: CollectedDeleteTarget = {
        ...base,
        purchase: { purchasedAt: '2026/09/01 10:00', amount: '1,320 JPY', imported: false },
        purchaseUnknown: false
      };
      const result = buildCollectedDeleteMessage(target);
      expect(result.warning).toEqual([
        '買った事実（2026/09/01 10:00 · 1,320 JPY）も一緒に消えます（まだ作品へ取り込んでいません）。',
        '作品側の鍵（サイトA / RJ01）と価格記録は消えません。'
      ]);
      expect(result.warning?.join('')).not.toContain('取り込み済み」の印');
    });

    it('購入が不明なら金額を出さず、戻ってきます注記も付けない', () => {
      const target: CollectedDeleteTarget = {
        ...base,
        purchase: null,
        purchaseUnknown: true
      };
      expect(buildCollectedDeleteMessage(target)).toEqual({
        heading: '採録を削除しますか？',
        body: ['「魔女の書斎」を削除します。'],
        warning: [
          '買った事実や「取り込み済み」の印があれば一緒に消えます。',
          '作品側の鍵（サイトA / RJ01）と価格記録は消えません。'
        ]
      });
    });

    it('購入ありでも purchaseUnknown が優先される（金額を出さない安全側）', () => {
      const target: CollectedDeleteTarget = {
        ...base,
        purchase: { purchasedAt: '2026/09/01 10:00', amount: '1,320 JPY', imported: true },
        purchaseUnknown: true
      };
      const result = buildCollectedDeleteMessage(target);
      expect(result.warning?.[0]).toBe('買った事実や「取り込み済み」の印があれば一緒に消えます。');
    });
  });

  describe('bulk', () => {
    it('下見取得中（breakdown が null）なら警告枠なし', () => {
      const target: CollectedDeleteTarget = { kind: 'bulk', count: 5, breakdown: null };
      expect(buildCollectedDeleteMessage(target)).toEqual({
        heading: '5 件の採録を削除しますか？',
        body: ['選択した 5 件を削除します。'],
        warning: null
      });
    });

    it('内訳が両方0件なら警告枠の代わりに戻ってきます注記', () => {
      const target: CollectedDeleteTarget = {
        kind: 'bulk',
        count: 5,
        breakdown: { linked: 0, purchased: 0 }
      };
      expect(buildCollectedDeleteMessage(target)).toEqual({
        heading: '5 件の採録を削除しますか？',
        body: [
          '選択した 5 件を削除します。',
          '拡張が同じ商品ページをまた採録すると、これらの行は戻ってきます。'
        ],
        warning: null
      });
    });

    it('紐付け済み・購入ありを含むなら内訳付きの警告枠', () => {
      const target: CollectedDeleteTarget = {
        kind: 'bulk',
        count: 5,
        breakdown: { linked: 2, purchased: 1 }
      };
      expect(buildCollectedDeleteMessage(target)).toEqual({
        heading: '5 件の採録を削除しますか？',
        body: ['選択した 5 件を削除します。'],
        warning: [
          '紐付け済み 2 件 · 購入あり 1 件 を含みます。',
          '買った事実と「取り込み済み」の印も一緒に消えます（作品側の鍵と価格記録は残ります）。'
        ]
      });
    });

    it('購入だけなら紐付けの行を並べない', () => {
      const target: CollectedDeleteTarget = {
        kind: 'bulk',
        count: 3,
        breakdown: { linked: 0, purchased: 1 }
      };
      expect(buildCollectedDeleteMessage(target)).toEqual({
        heading: '3 件の採録を削除しますか？',
        body: ['選択した 3 件を削除します。'],
        warning: [
          '購入あり 1 件 を含みます。',
          '買った事実と「取り込み済み」の印も一緒に消えます（作品側の鍵と価格記録は残ります）。'
        ]
      });
    });

    it('買った事実が1件も無いなら金額の話をしない', () => {
      const target: CollectedDeleteTarget = {
        kind: 'bulk',
        count: 4,
        breakdown: { linked: 2, purchased: 0 }
      };
      expect(buildCollectedDeleteMessage(target)).toEqual({
        heading: '4 件の採録を削除しますか？',
        body: ['選択した 4 件を削除します。'],
        warning: [
          '紐付け済み 2 件 を含みます。',
          '「取り込み済み」の印も一緒に消えます（作品側の鍵は残ります）。'
        ]
      });
    });
  });
});
