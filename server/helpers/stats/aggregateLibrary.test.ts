// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import {
  aggregateLibrary,
  type AggregateLibraryInput,
  type LibraryContentRow
} from './aggregateLibrary';
import { JST_OFFSET_MINUTES } from './dayBoundary';

const CONTENT_TYPES = [
  { id: 'manga', name: '漫画' },
  { id: 'video', name: '動画' },
  { id: 'novel', name: '小説' },
  { id: 'image', name: '画像' }
];

const JST_4AM = { tzOffsetMinutes: JST_OFFSET_MINUTES, boundaryHour: 4 };

/** JST（UTC+9）の壁時計時刻を Date へ直す */
const jst = (s: string) => new Date(`${s}+09:00`);

function row(over: Partial<LibraryContentRow> & { id: number }): LibraryContentRow {
  return {
    title: `作品${over.id}`,
    contentTypeId: 'manga',
    parentContentId: null,
    deletedAt: null,
    createdAt: jst('2026-01-15T12:00:00'),
    thumbnailPath: '/thumbs/1.jpg',
    score: 3,
    seriesId: null,
    volNumber: null,
    ...over
  };
}

function run(over: Partial<AggregateLibraryInput> = {}) {
  return aggregateLibrary({
    rows: [],
    visibleIds: null,
    files: [],
    tagAssignments: [],
    contentTypes: CONTENT_TYPES,
    series: [],
    dayOptions: JST_4AM,
    ...over
  });
}

const typeOf = (r: ReturnType<typeof run>, id: string) => r.contentTypes.find((t) => t.id === id)!;

describe('aggregateLibrary 種別内訳', () => {
  it('種別ごとに作品数と容量を集計し、容量の降順で返す', () => {
    const result = run({
      rows: [row({ id: 1 }), row({ id: 2 }), row({ id: 3, contentTypeId: 'video' })],
      files: [
        { contentId: 1, length: null, bytes: 100 },
        { contentId: 2, length: null, bytes: 50 },
        { contentId: 3, length: null, bytes: 900 }
      ]
    });

    expect(result.contentTypes.map((t) => t.id)).toEqual(['video', 'manga', 'novel', 'image']);
    expect(typeOf(result, 'manga')).toMatchObject({ name: '漫画', count: 2, bytes: 150 });
    expect(typeOf(result, 'video')).toMatchObject({ count: 1, bytes: 900 });
  });

  it('作品が 0 件の種別も欠落させない', () => {
    const result = run({ rows: [row({ id: 1 })] });

    expect(typeOf(result, 'novel')).toEqual({
      id: 'novel',
      name: '小説',
      count: 0,
      bytes: 0,
      pages: 0,
      durationMs: 0,
      chars: 0
    });
  });

  it('バリアントは作品数から除き、容量には含める', () => {
    // 一覧は parentContentId: null で本体しか返さないので作品数は本体のみ。
    // 一方バリアントは実際にディスクを食っているため容量には算入する
    const result = run({
      rows: [row({ id: 1 }), row({ id: 2, parentContentId: 1 })],
      files: [
        { contentId: 1, length: null, bytes: 100 },
        { contentId: 2, length: null, bytes: 700 }
      ]
    });

    expect(typeOf(result, 'manga')).toMatchObject({ count: 1, bytes: 800 });
    expect(result.totals).toMatchObject({ count: 1, bytes: 800 });
  });

  it('length を種別ごとの単位（ページ / ミリ秒 / 文字）へ振り分ける', () => {
    const result = run({
      rows: [
        row({ id: 1, contentTypeId: 'manga' }),
        row({ id: 2, contentTypeId: 'video' }),
        row({ id: 3, contentTypeId: 'novel' })
      ],
      files: [
        { contentId: 1, length: 120, bytes: 0 },
        { contentId: 1, length: 80, bytes: 0 },
        { contentId: 2, length: 60_000, bytes: 0 },
        { contentId: 3, length: 300_000, bytes: 0 }
      ]
    });

    expect(typeOf(result, 'manga')).toMatchObject({ pages: 200, durationMs: 0, chars: 0 });
    expect(typeOf(result, 'video')).toMatchObject({ pages: 0, durationMs: 60_000, chars: 0 });
    expect(typeOf(result, 'novel')).toMatchObject({ pages: 0, durationMs: 0, chars: 300_000 });
    expect(result.totals).toMatchObject({ pages: 200, durationMs: 60_000, chars: 300_000 });
  });

  it('image はファイル数をページ数として数える', () => {
    // image は 1 ファイル = 1 ページで ContentFile.length を持たない
    // （server/helpers/fileLength.ts が null を返す）
    const result = run({
      rows: [row({ id: 1, contentTypeId: 'image' })],
      files: [
        { contentId: 1, length: null, bytes: 10 },
        { contentId: 1, length: null, bytes: 20 },
        { contentId: 1, length: null, bytes: 30 }
      ]
    });

    expect(typeOf(result, 'image')).toMatchObject({ pages: 3, bytes: 60 });
  });

  it('バリアントのページ数・再生時間は二重計上しない', () => {
    // 高画質版は同じ作品の別形式なので「総ページ数」に足すと蔵書量が水増しされる。
    // 容量だけが二重に乗る（= ディスクの実態）
    const result = run({
      rows: [row({ id: 1 }), row({ id: 2, parentContentId: 1 })],
      files: [
        { contentId: 1, length: 100, bytes: 10 },
        { contentId: 2, length: 100, bytes: 90 }
      ]
    });

    expect(typeOf(result, 'manga')).toMatchObject({ pages: 100, bytes: 100 });
  });

  it('論理削除済みは全ての集計から除く', () => {
    // 外すと /contents の totalCount と食い違う
    const result = run({
      rows: [
        row({ id: 1 }),
        row({ id: 2, deletedAt: jst('2026-08-01T00:00:00'), seriesId: null, score: 0 }),
        row({ id: 3, parentContentId: 1, deletedAt: jst('2026-08-01T00:00:00') })
      ],
      files: [
        { contentId: 1, length: null, bytes: 100 },
        { contentId: 2, length: null, bytes: 50 },
        { contentId: 3, length: null, bytes: 70 }
      ]
    });

    expect(typeOf(result, 'manga')).toMatchObject({ count: 1, bytes: 100 });
    expect(result.health.total).toBe(1);
    expect(result.health.unrated).toBe(0);
    expect(result.variantBytes).toBe(0);
    expect(result.growth.map((g) => g.total)).toEqual([1]);
  });

  it('ファイルが 1 件も無い作品は 0 として扱う', () => {
    const result = run({ rows: [row({ id: 1 }), row({ id: 2 })], files: [] });

    expect(typeOf(result, 'manga')).toMatchObject({ count: 2, bytes: 0, pages: 0 });
  });

  it('マスタに無い種別の作品は内訳に現れない', () => {
    const result = run({
      rows: [row({ id: 1, contentTypeId: 'game' })],
      files: [{ contentId: 1, length: null, bytes: 100 }]
    });

    expect(result.contentTypes.map((t) => t.id)).not.toContain('game');
  });
});

describe('aggregateLibrary 成長曲線', () => {
  const originalTz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = originalTz;
  });

  it('createdAt を月バケットに畳んで増分と累計を返す', () => {
    const result = run({
      rows: [
        row({ id: 1, createdAt: jst('2026-01-10T12:00:00') }),
        row({ id: 2, createdAt: jst('2026-01-20T12:00:00') }),
        row({ id: 3, createdAt: jst('2026-03-01T12:00:00') })
      ],
      files: [
        { contentId: 1, length: null, bytes: 10 },
        { contentId: 2, length: null, bytes: 20 },
        { contentId: 3, length: null, bytes: 5 }
      ]
    });

    expect(result.growth).toEqual([
      { month: '2026-01', added: 2, addedBytes: 30, total: 2, totalBytes: 30 },
      { month: '2026-02', added: 0, addedBytes: 0, total: 2, totalBytes: 30 },
      { month: '2026-03', added: 1, addedBytes: 5, total: 3, totalBytes: 35 }
    ]);
  });

  it('作品が 1 件も無いと空配列を返す', () => {
    expect(run().growth).toEqual([]);
  });

  it('年をまたいでも月を連続させる', () => {
    const result = run({
      rows: [
        row({ id: 1, createdAt: jst('2025-11-10T12:00:00') }),
        row({ id: 2, createdAt: jst('2026-02-10T12:00:00') })
      ]
    });

    expect(result.growth.map((g) => g.month)).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
  });

  it('月バケットは日境界設定に従う（月初の深夜は前月に入る）', () => {
    // toStatMonth を通していないと 2026-09 に落ちる
    const result = run({ rows: [row({ id: 1, createdAt: jst('2026-09-01T01:00:00') })] });

    expect(result.growth.map((g) => g.month)).toEqual(['2026-08']);
  });

  it('プロセスの TZ に依存しない', () => {
    // 本番は Docker（TZ 未設定 = UTC）、開発機は JST
    const rows = [row({ id: 1, createdAt: jst('2026-09-01T01:00:00') })];
    process.env.TZ = 'UTC';
    const asUtc = run({ rows }).growth;
    process.env.TZ = 'America/New_York';
    const asNy = run({ rows }).growth;

    expect(asUtc.map((g) => g.month)).toEqual(['2026-08']);
    expect(asNy).toEqual(asUtc);
  });

  it('増分の作品数は本体のみ、バイト数はバリアント込みで数える', () => {
    const result = run({
      rows: [
        row({ id: 1, createdAt: jst('2026-01-10T12:00:00') }),
        row({ id: 2, parentContentId: 1, createdAt: jst('2026-02-10T12:00:00') })
      ],
      files: [
        { contentId: 1, length: null, bytes: 10 },
        { contentId: 2, length: null, bytes: 90 }
      ]
    });

    expect(result.growth).toEqual([
      { month: '2026-01', added: 1, addedBytes: 10, total: 1, totalBytes: 10 },
      { month: '2026-02', added: 0, addedBytes: 90, total: 1, totalBytes: 100 }
    ]);
  });
});

describe('aggregateLibrary メタデータ健全性', () => {
  it('未タグ / 未評価 / サムネ欠落 / シリーズ未設定 を分子と分母で返す', () => {
    const result = run({
      rows: [
        row({ id: 1, score: 4, seriesId: 10, volNumber: 1 }),
        row({ id: 2, score: 0, thumbnailPath: null }),
        row({ id: 3, score: null, thumbnailPath: '' })
      ],
      tagAssignments: [{ contentId: 1 }, { contentId: 1 }],
      series: [{ id: 10, title: 'シリーズA' }]
    });

    expect(result.health).toEqual({
      total: 3,
      untagged: 2,
      unrated: 2, // score が 0 と null の 2 件（0 は「未評価」の既定値）
      missingThumbnail: 2, // null と空文字
      noSeries: 2
    });
  });

  it('分母にバリアントを含めない', () => {
    const result = run({
      rows: [row({ id: 1 }), row({ id: 2, parentContentId: 1, thumbnailPath: null })],
      tagAssignments: [{ contentId: 1 }]
    });

    expect(result.health).toMatchObject({ total: 1, missingThumbnail: 0, untagged: 0 });
  });

  it('作品が 0 件なら全て 0 を返す', () => {
    expect(run().health).toEqual({
      total: 0,
      untagged: 0,
      unrated: 0,
      missingThumbnail: 0,
      noSeries: 0
    });
  });
});

describe('aggregateLibrary シリーズ巻抜け', () => {
  const SERIES = [
    { id: 10, title: 'シリーズA' },
    { id: 20, title: 'シリーズB' }
  ];

  const vol = (id: number, seriesId: number, volNumber: number) => row({ id, seriesId, volNumber });

  it('欠番を列挙する', () => {
    const result = run({
      rows: [vol(1, 10, 1), vol(2, 10, 2), vol(3, 10, 5)],
      series: SERIES
    });

    expect(result.seriesGaps).toEqual([
      { seriesId: 10, title: 'シリーズA', from: 1, to: 5, missing: [3, 4] }
    ]);
  });

  it('欠番の無いシリーズは返さない', () => {
    const result = run({ rows: [vol(1, 10, 1), vol(2, 10, 2)], series: SERIES });

    expect(result.seriesGaps).toEqual([]);
  });

  it('小数巻は欠番判定から除外する', () => {
    // 1.5 巻を持っていても「2 巻がある」ことにはならず、逆に 1.5 が欠番扱いにもならない
    const result = run({
      rows: [vol(1, 10, 1), vol(2, 10, 1.5), vol(3, 10, 3)],
      series: SERIES
    });

    expect(result.seriesGaps).toEqual([
      { seriesId: 10, title: 'シリーズA', from: 1, to: 3, missing: [2] }
    ]);
  });

  it('巻数未設定・シリーズ未設定の作品は無視する', () => {
    const result = run({
      rows: [vol(1, 10, 1), row({ id: 2, seriesId: 10 }), row({ id: 3, volNumber: 3 })],
      series: SERIES
    });

    expect(result.seriesGaps).toEqual([]);
  });

  it('バリアントは巻として数えない', () => {
    // バリアントは親と同じ巻番号を持ち得るため、範囲の算出に混ぜない
    const result = run({
      rows: [vol(1, 10, 1), row({ id: 2, parentContentId: 1, seriesId: 10, volNumber: 9 })],
      series: SERIES
    });

    expect(result.seriesGaps).toEqual([]);
  });

  it('欠番の多い順に返す', () => {
    const result = run({
      rows: [vol(1, 10, 1), vol(2, 10, 4), vol(3, 20, 1), vol(4, 20, 3)],
      series: SERIES
    });

    expect(result.seriesGaps.map((g) => g.seriesId)).toEqual([10, 20]);
  });

  it('series マスタに無い seriesId は返さない', () => {
    const result = run({ rows: [vol(1, 99, 1), vol(2, 99, 3)], series: SERIES });

    expect(result.seriesGaps).toEqual([]);
  });

  it('巻数の桁間違いで欠番リストが膨張しないよう極端に広い範囲は捨てる', () => {
    const result = run({ rows: [vol(1, 10, 1), vol(2, 10, 20260814)], series: SERIES });

    expect(result.seriesGaps).toEqual([]);
  });

  it('視聴制限で見えない巻を持っていれば欠番にしない', () => {
    // 所持判定を visibleIds で絞ると「持っているのに抜けている」と嘘をつく
    const result = run({
      rows: [vol(1, 10, 1), vol(2, 10, 2), vol(3, 10, 3)],
      visibleIds: new Set([1, 3]),
      series: SERIES
    });

    expect(result.seriesGaps).toEqual([]);
  });

  it('範囲は見える巻から取る（見えない巻の存在を漏らさない）', () => {
    // 5 巻が見えないユーザーに 2〜4 巻の欠番を出すと 5 巻の存在が漏れる
    const result = run({
      rows: [vol(1, 10, 1), vol(2, 10, 5)],
      visibleIds: new Set([1]),
      series: SERIES
    });

    expect(result.seriesGaps).toEqual([]);
  });

  it('1 巻も見えないシリーズはタイトルごと返さない', () => {
    const result = run({
      rows: [vol(1, 10, 1), vol(2, 10, 3)],
      visibleIds: new Set([]),
      series: SERIES
    });

    expect(result.seriesGaps).toEqual([]);
  });
});

describe('aggregateLibrary バリアント重複容量', () => {
  it('parentContentId が非 null の作品の総バイト数を返す', () => {
    const result = run({
      rows: [
        row({ id: 1 }),
        row({ id: 2, parentContentId: 1 }),
        row({ id: 3, parentContentId: 1 }),
        row({ id: 4 })
      ],
      files: [
        { contentId: 1, length: null, bytes: 100 },
        { contentId: 2, length: null, bytes: 30 },
        { contentId: 3, length: null, bytes: 40 },
        { contentId: 4, length: null, bytes: 500 }
      ]
    });

    expect(result.variantBytes).toBe(70);
    expect(result.totals.bytes).toBe(670);
  });
});

describe('aggregateLibrary 視聴制限', () => {
  it('visibleIds を絞っても合計値は変わらず、タイトルを返す一覧だけが減る', () => {
    const base = {
      rows: [
        row({ id: 1, seriesId: 10, volNumber: 1 }),
        row({ id: 2, seriesId: 10, volNumber: 3 }),
        row({ id: 3, parentContentId: 1 })
      ],
      files: [
        { contentId: 1, length: 10, bytes: 100 },
        { contentId: 2, length: 20, bytes: 200 },
        { contentId: 3, length: 10, bytes: 300 }
      ],
      series: [{ id: 10, title: 'シリーズA' }]
    };

    const all = run({ ...base, visibleIds: null });
    const limited = run({ ...base, visibleIds: new Set([2]) });

    expect(limited.contentTypes).toEqual(all.contentTypes);
    expect(limited.growth).toEqual(all.growth);
    expect(limited.health).toEqual(all.health);
    expect(limited.variantBytes).toEqual(all.variantBytes);
    expect(limited.totals).toEqual(all.totals);
    // 1 巻が見えないので範囲が 3〜3 に縮み、欠番は消える
    expect(all.seriesGaps.map((g) => g.missing)).toEqual([[2]]);
    expect(limited.seriesGaps).toEqual([]);
  });
});
