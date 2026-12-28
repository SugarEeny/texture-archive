// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { aggregateUsage, type UsageContentRow } from './aggregate';

const CONTENT_TYPES = [
  { id: 'manga', name: '漫画' },
  { id: 'video', name: '動画' }
];

function row(over: Partial<UsageContentRow> & { id: number }): UsageContentRow {
  return {
    title: `作品${over.id}`,
    label: null,
    contentTypeId: 'manga',
    parentContentId: null,
    deletedAt: null,
    maturityRatingId: null,
    ...over
  };
}

describe('aggregateUsage', () => {
  it('バリアントを親に合算し、容量の降順で返す', () => {
    const result = aggregateUsage({
      rows: [row({ id: 1 }), row({ id: 2 }), row({ id: 3, parentContentId: 1 })],
      visibleIds: null,
      bytesByContentId: new Map([
        [1, 100],
        [2, 250],
        [3, 200]
      ]),
      contentTypes: CONTENT_TYPES
    });

    // 親1 は自身 100 + バリアント 200 = 300 で、単体 250 の親2 を上回る
    expect(result.contents.items.map((c) => [c.id, c.bytes])).toEqual([
      [1, 300],
      [2, 250]
    ]);
    expect(result.contents.items[0].ownBytes).toBe(100);
    expect(result.contents.items[0].variants).toEqual([
      { id: 3, title: '作品3', label: null, bytes: 200 }
    ]);
  });

  it('本体とバリアントの label を保持する', () => {
    const result = aggregateUsage({
      rows: [
        row({ id: 1, label: 'オリジナル' }),
        row({ id: 2, parentContentId: 1, label: '高画質版' })
      ],
      visibleIds: null,
      bytesByContentId: new Map([
        [1, 100],
        [2, 200]
      ]),
      contentTypes: CONTENT_TYPES
    });

    expect(result.contents.items[0].label).toBe('オリジナル');
    expect(result.contents.items[0].variants[0].label).toBe('高画質版');
  });

  it('バリアントは入力順によらず id 昇順で返す', () => {
    // 表示名の "variantN" はこの並び順で採番するため、カード/ビューアーの
    // childVariants（orderBy id asc）と一致させる必要がある
    const result = aggregateUsage({
      rows: [
        row({ id: 1 }),
        row({ id: 12, parentContentId: 1 }),
        row({ id: 10, parentContentId: 1 }),
        row({ id: 11, parentContentId: 1 })
      ],
      visibleIds: null,
      bytesByContentId: new Map([
        [1, 100],
        [10, 10],
        [11, 20],
        [12, 30]
      ]),
      contentTypes: CONTENT_TYPES
    });

    expect(result.contents.items[0].variants.map((v) => v.id)).toEqual([10, 11, 12]);
  });

  it('論理削除済みはゴミ箱に集計し、一覧と種類別からは除く', () => {
    const result = aggregateUsage({
      rows: [row({ id: 1 }), row({ id: 2, deletedAt: new Date('2026-08-01') })],
      visibleIds: null,
      bytesByContentId: new Map([
        [1, 100],
        [2, 50]
      ]),
      contentTypes: CONTENT_TYPES
    });

    expect(result.trash).toEqual({ bytes: 50, count: 1 });
    expect(result.contents.items.map((c) => c.id)).toEqual([1]);
    expect(result.contentTypes.find((t) => t.id === 'manga')).toEqual({
      id: 'manga',
      name: '漫画',
      bytes: 100,
      count: 1
    });
  });

  it('visibleIds を絞っても種類別とゴミ箱の合計は変わらず、一覧だけが減る', () => {
    const base = {
      rows: [row({ id: 1 }), row({ id: 2 }), row({ id: 3, deletedAt: new Date('2026-08-01') })],
      bytesByContentId: new Map([
        [1, 100],
        [2, 250],
        [3, 30]
      ]),
      contentTypes: CONTENT_TYPES
    };

    const all = aggregateUsage({ ...base, visibleIds: null });
    const limited = aggregateUsage({ ...base, visibleIds: new Set([1]) });

    // 合計値は全体のまま（容量だけではタイトルが漏れないため安全）
    expect(limited.contentTypes).toEqual(all.contentTypes);
    expect(limited.trash).toEqual(all.trash);
    expect(limited.contents.items.map((c) => c.id)).toEqual([1]);
  });

  it('親が視聴制限で見えない場合、見えるバリアントを行として昇格させる', () => {
    const result = aggregateUsage({
      rows: [row({ id: 1 }), row({ id: 2, parentContentId: 1 })],
      visibleIds: new Set([2]),
      bytesByContentId: new Map([
        [1, 100],
        [2, 70]
      ]),
      contentTypes: CONTENT_TYPES
    });

    // 親に合算すると見えないはずの親のタイトルが出てしまうため、単独行にする
    expect(result.contents.items).toHaveLength(1);
    expect(result.contents.items[0].id).toBe(2);
    expect(result.contents.items[0].bytes).toBe(70);
    expect(result.contents.items[0].variants).toEqual([]);
    // 見えない親へリダイレクトされる行なので、UI 側がリンクを外せるよう印を付ける
    expect(result.contents.items[0].isVariant).toBe(true);
  });

  it('通常の行には昇格の印を付けない', () => {
    const result = aggregateUsage({
      rows: [row({ id: 1 }), row({ id: 2, parentContentId: 1 })],
      visibleIds: null,
      bytesByContentId: new Map([
        [1, 100],
        [2, 70]
      ]),
      contentTypes: CONTENT_TYPES
    });

    expect(result.contents.items[0].isVariant).toBe(false);
  });

  it('作品が 0 件の種類も一覧に残す', () => {
    const result = aggregateUsage({
      rows: [row({ id: 1, contentTypeId: 'manga' })],
      visibleIds: null,
      bytesByContentId: new Map([[1, 100]]),
      contentTypes: CONTENT_TYPES
    });

    expect(result.contentTypes.find((t) => t.id === 'video')).toEqual({
      id: 'video',
      name: '動画',
      bytes: 0,
      count: 0
    });
  });

  it('走査でサイズが取れなかった作品は 0 として扱う', () => {
    const result = aggregateUsage({
      rows: [row({ id: 1 }), row({ id: 2 })],
      visibleIds: null,
      bytesByContentId: new Map([[1, 100]]),
      contentTypes: CONTENT_TYPES
    });

    expect(result.contents.items.map((c) => [c.id, c.bytes])).toEqual([
      [1, 100],
      [2, 0]
    ]);
  });

  it('21 件以上あれば上位 20 件だけ返し、残りは件数と合計で示す', () => {
    // id と同じバイト数にすると降順 = id の降順。21〜1 の 21 件を作る
    const ids = Array.from({ length: 21 }, (_, i) => i + 1);
    const result = aggregateUsage({
      rows: ids.map((id) => row({ id })),
      visibleIds: null,
      bytesByContentId: new Map(ids.map((id) => [id, id])),
      contentTypes: CONTENT_TYPES
    });

    // 最小の 1 件（id=1 / 1 バイト）だけが溢れる
    expect(result.contents.items.map((c) => c.id)).toEqual(ids.slice(1).reverse());
    expect(result.contents.restCount).toBe(1);
    expect(result.contents.restBytes).toBe(1);
  });

  it('20 件以下なら溢れは 0 件 0 バイトになる', () => {
    const result = aggregateUsage({
      rows: [row({ id: 1 }), row({ id: 2 })],
      visibleIds: null,
      bytesByContentId: new Map([
        [1, 100],
        [2, 250]
      ]),
      contentTypes: CONTENT_TYPES
    });

    expect(result.contents.items).toHaveLength(2);
    expect(result.contents.restCount).toBe(0);
    expect(result.contents.restBytes).toBe(0);
  });

  it('視聴制限で絞ったあとに切るので、制限ユーザーでも 20 件まで埋まる', () => {
    // 30 件のうち偶数 id の 15 件だけが見える。先に切ると 20 件に満たなくなる
    const ids = Array.from({ length: 30 }, (_, i) => i + 1);
    const visible = ids.filter((id) => id % 2 === 0);
    const result = aggregateUsage({
      rows: ids.map((id) => row({ id })),
      visibleIds: new Set(visible),
      bytesByContentId: new Map(ids.map((id) => [id, id])),
      contentTypes: CONTENT_TYPES
    });

    expect(result.contents.items).toHaveLength(15);
    expect(result.contents.restCount).toBe(0);
  });
});
