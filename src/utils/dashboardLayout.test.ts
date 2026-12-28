import { describe, it, expect } from 'vitest';
import { DEFAULT_BOX_STYLE } from '../types/dashboard';
import type { DashboardGroup, DashboardWidget, GridRect } from '../types/dashboard';
import {
  CANVAS_MARGIN,
  CANVAS_PADDING,
  GROUP_MARGIN,
  GROUP_PADDING,
  NARROW_BREAKPOINT,
  findFreeSlot,
  flattenForNarrow,
  fromRglLayout,
  groupContentRows,
  toRglLayout,
  rectsOverlap,
  resolveCanvasMetrics,
  resolveGroupMetrics,
  shouldUseNarrowList,
  isGroupActive,
  shouldShowCanvasGuides,
  bodyContentRows,
  resolveGuideRows,
  GUIDE_SPARE_ROWS
} from './dashboardLayout';

/** この関数群は Content に依存しないので、型を満たす最小のテキストウィジェットで十分 */
const makeWidget = (id: string, layout: GridRect): DashboardWidget => ({
  id,
  type: 'text',
  layout,
  style: DEFAULT_BOX_STYLE,
  text: '',
  size: 'md',
  align: 'left',
  weight: 'normal'
});

const makeGroup = (
  id: string,
  layout: GridRect,
  widgets: DashboardWidget[] = []
): DashboardGroup => ({
  id,
  layout,
  innerCols: 12,
  innerRows: 6,
  style: DEFAULT_BOX_STYLE,
  widgets
});

describe('resolveCanvasMetrics', () => {
  it("fitMode='scroll' は指定された rowHeight をそのまま返し、行数を制限しない", () => {
    const metrics = resolveCanvasMetrics({
      fitMode: 'scroll',
      rowHeight: 40,
      rows: 16,
      containerHeight: 800,
      margin: CANVAS_MARGIN,
      containerPadding: CANVAS_PADDING
    });
    expect(metrics.rowHeight).toBe(40);
    expect(metrics.maxRows).toBe(Number.POSITIVE_INFINITY);
  });

  it("fitMode='fit' は余白を差し引いた高さを行数で割る", () => {
    // 手計算: (800 - 0*2 - 8*(4-1)) / 4 = 776 / 4 = 194
    const metrics = resolveCanvasMetrics({
      fitMode: 'fit',
      rowHeight: 40,
      rows: 4,
      containerHeight: 800,
      margin: 8,
      containerPadding: 0
    });
    expect(metrics.rowHeight).toBe(194);
    expect(metrics.maxRows).toBe(4);
  });

  it("fitMode='fit' は containerPadding を上下ぶん差し引き、端数を切り捨てる", () => {
    // 手計算: (600 - 10*2 - 8*(5-1)) / 5 = 548 / 5 = 109.6 → 109
    const metrics = resolveCanvasMetrics({
      fitMode: 'fit',
      rowHeight: 40,
      rows: 5,
      containerHeight: 600,
      margin: 8,
      containerPadding: 10
    });
    expect(metrics.rowHeight).toBe(109);
  });

  it('コンテナ高さが 0 の初回レンダリングでも 8px を下回らない', () => {
    const metrics = resolveCanvasMetrics({
      fitMode: 'fit',
      rowHeight: 40,
      rows: 4,
      containerHeight: 0,
      margin: 8,
      containerPadding: 0
    });
    expect(metrics.rowHeight).toBe(8);
  });

  it('rows=0 でも 0 除算にならず例外を投げない', () => {
    const metrics = resolveCanvasMetrics({
      fitMode: 'fit',
      rowHeight: 40,
      rows: 0,
      containerHeight: 800,
      margin: 8,
      containerPadding: 0
    });
    // rows は 1 として扱われる
    expect(metrics.rowHeight).toBe(800);
    expect(metrics.maxRows).toBe(1);
    expect(Number.isFinite(metrics.rowHeight)).toBe(true);
  });
});

describe('resolveGroupMetrics', () => {
  it('幅と高さの両方をグループの箱から逆算する', () => {
    // 手計算: 幅 (400 - 8*2 - 6*(12-1)) / 12 = 318 / 12 = 26.5 → 26
    //         高さ (300 - 8*2 - 6*(6-1)) / 6 = 254 / 6 = 42.33 → 42
    const metrics = resolveGroupMetrics({
      groupWidth: 400,
      groupHeight: 300,
      innerCols: 12,
      innerRows: 6,
      margin: 6,
      containerPadding: 8
    });
    expect(metrics.colWidth).toBe(26);
    expect(metrics.rowHeight).toBe(42);
  });

  // 回帰防止: セルを正方にしていた頃はグループの高さと中身の高さが独立に決まり、
  // どうリサイズしても一致せず中身が切れていた（実機で発覚）
  it('高さを変えると rowHeight だけが追従し、colWidth は変わらない', () => {
    const base = {
      groupWidth: 400,
      innerCols: 12,
      innerRows: 6,
      margin: 6,
      containerPadding: 8
    };
    const short = resolveGroupMetrics({ ...base, groupHeight: 300 });
    const tall = resolveGroupMetrics({ ...base, groupHeight: 600 });
    expect(tall.rowHeight).toBeGreaterThan(short.rowHeight);
    expect(tall.colWidth).toBe(short.colWidth);
  });

  it('内側の行数を増やすと1行あたりの高さが縮む（箱は埋めきったまま）', () => {
    const base = {
      groupWidth: 400,
      groupHeight: 600,
      innerCols: 12,
      margin: 6,
      containerPadding: 8
    };
    expect(resolveGroupMetrics({ ...base, innerRows: 12 }).rowHeight).toBeLessThan(
      resolveGroupMetrics({ ...base, innerRows: 6 }).rowHeight
    );
  });

  it('余白に足りない大きさでも 1px を下回らない', () => {
    const metrics = resolveGroupMetrics({
      groupWidth: 10,
      groupHeight: 10,
      innerCols: 24,
      innerRows: 24,
      margin: GROUP_MARGIN,
      containerPadding: GROUP_PADDING
    });
    expect(metrics.colWidth).toBe(1);
    expect(metrics.rowHeight).toBe(1);
  });

  it('innerRows が 0 でも 0 除算にならない', () => {
    expect(() =>
      resolveGroupMetrics({
        groupWidth: 400,
        groupHeight: 300,
        innerCols: 12,
        innerRows: 0,
        margin: 6,
        containerPadding: 8
      })
    ).not.toThrow();
  });
});

describe('shouldUseNarrowList', () => {
  it('しきい値未満なら1列展開する', () => {
    expect(shouldUseNarrowList(NARROW_BREAKPOINT - 1, false)).toBe(true);
  });

  it('しきい値ちょうど以上はグリッドのまま', () => {
    expect(shouldUseNarrowList(NARROW_BREAKPOINT, false)).toBe(false);
    expect(shouldUseNarrowList(NARROW_BREAKPOINT + 400, false)).toBe(false);
  });

  // fit はフォトフレーム用途なので、狭い端末でも縮小したグリッドを見せる
  it('forceGrid なら狭くても展開しない', () => {
    expect(shouldUseNarrowList(320, true)).toBe(false);
  });

  // 幅 0 は「まだ測れていない」。ここで展開すると初回に1列で描いてからグリッドへ跳ねる
  it('幅が未測定（0以下）なら展開しない', () => {
    expect(shouldUseNarrowList(0, false)).toBe(false);
    expect(shouldUseNarrowList(-10, false)).toBe(false);
  });
});

describe('isGroupActive', () => {
  it('グループ自身を選んでいれば真', () => {
    expect(isGroupActive(makeGroup('g1', { x: 0, y: 0, w: 4, h: 2 }), 'g1')).toBe(true);
  });

  // 設定中のグループが他の下に潜ると触れなくなるので、中のウィジェット選択でも焦点扱いにする
  it('中のウィジェットを選んでいても真', () => {
    const group = makeGroup('g1', { x: 0, y: 0, w: 4, h: 2 }, [
      makeWidget('w1', { x: 0, y: 0, w: 2, h: 2 })
    ]);
    expect(isGroupActive(group, 'w1')).toBe(true);
  });

  it('無関係な ID や未選択なら偽', () => {
    const group = makeGroup('g1', { x: 0, y: 0, w: 4, h: 2 });
    expect(isGroupActive(group, 'other')).toBe(false);
    expect(isGroupActive(group, null)).toBe(false);
  });
});

describe('resolveGuideRows', () => {
  const body = {
    groups: [
      makeGroup('g1', { x: 0, y: 0, w: 12, h: 4 }),
      makeGroup('g2', { x: 0, y: 4, w: 12, h: 6 })
    ]
  };

  it('行数が決まっている（1画面フィット）ならその行数をそのまま使う', () => {
    expect(resolveGuideRows(body, 16)).toBe(16);
  });

  // 実測高さから逆算していた頃は、ResizeObserver の計測を1回でも取りこぼすと
  // 高さが 0 のままになって罫線が丸ごと消えていた（実機で発生）
  it('行数無制限（スクロール）なら body の内容 + 余白ぶんから出す（実測に依存しない）', () => {
    expect(resolveGuideRows(body, Number.POSITIVE_INFINITY)).toBe(10 + GUIDE_SPARE_ROWS);
  });

  it('空の body でも余白ぶんは敷く（引っ張って置ける場所を見せる）', () => {
    expect(resolveGuideRows({ groups: [] }, Number.POSITIVE_INFINITY)).toBe(GUIDE_SPARE_ROWS);
  });
});

describe('bodyContentRows', () => {
  it('最下端の行を返す', () => {
    const body = {
      groups: [
        makeGroup('g1', { x: 0, y: 0, w: 12, h: 4 }),
        makeGroup('g2', { x: 0, y: 7, w: 12, h: 3 })
      ]
    };
    expect(bodyContentRows(body)).toBe(10);
  });

  it('0件なら 0', () => {
    expect(bodyContentRows({ groups: [] })).toBe(0);
  });
});

describe('shouldShowCanvasGuides', () => {
  it('編集中で何も選んでいなければ出す', () => {
    expect(shouldShowCanvasGuides(true, null)).toBe(true);
  });

  // 選択中はそのグループが内側の方眼を出すので、両方敷くと粗さの違う格子が重なって
  // どちらの分解能を見ているのか分からなくなる
  it('何かを選んでいる間は出さない（グループ側に譲る）', () => {
    expect(shouldShowCanvasGuides(true, 'g1')).toBe(false);
  });

  it('閲覧中は選択の有無によらず出さない', () => {
    expect(shouldShowCanvasGuides(false, null)).toBe(false);
    expect(shouldShowCanvasGuides(false, 'g1')).toBe(false);
  });
});

describe('rectsOverlap', () => {
  it('領域が交差していれば true', () => {
    expect(rectsOverlap({ x: 0, y: 0, w: 4, h: 4 }, { x: 2, y: 2, w: 4, h: 4 })).toBe(true);
  });

  it('横に辺が接するだけなら false', () => {
    expect(rectsOverlap({ x: 0, y: 0, w: 4, h: 4 }, { x: 4, y: 0, w: 4, h: 4 })).toBe(false);
  });

  it('縦に辺が接するだけなら false', () => {
    expect(rectsOverlap({ x: 0, y: 0, w: 4, h: 2 }, { x: 0, y: 2, w: 4, h: 2 })).toBe(false);
  });

  it('完全に離れていれば false', () => {
    expect(rectsOverlap({ x: 0, y: 0, w: 2, h: 2 }, { x: 8, y: 8, w: 2, h: 2 })).toBe(false);
  });
});

describe('findFreeSlot', () => {
  it('既存アイテムが無ければ左上 (0,0)', () => {
    expect(findFreeSlot([], { w: 2, h: 2 }, 12)).toEqual({ x: 0, y: 0, w: 2, h: 2 });
  });

  it('左が埋まっていれば同じ行の右へ寄せる', () => {
    const occupied: GridRect[] = [{ x: 0, y: 0, w: 4, h: 2 }];
    expect(findFreeSlot(occupied, { w: 3, h: 1 }, 12)).toEqual({ x: 4, y: 0, w: 3, h: 1 });
  });

  it('行が埋まっていれば次の行へ落ちる', () => {
    const occupied: GridRect[] = [{ x: 0, y: 0, w: 12, h: 1 }];
    expect(findFreeSlot(occupied, { w: 2, h: 1 }, 12)).toEqual({ x: 0, y: 1, w: 2, h: 1 });
  });

  it('高さのあるアイテムは重ならない行まで下がる', () => {
    // y=0 の行は右に 2 列しか空いていないので w=4 は入らない
    const occupied: GridRect[] = [{ x: 0, y: 0, w: 10, h: 3 }];
    expect(findFreeSlot(occupied, { w: 4, h: 2 }, 12)).toEqual({ x: 0, y: 3, w: 4, h: 2 });
  });

  it('w がキャンバス列数を超える場合は cols にクランプする', () => {
    expect(findFreeSlot([], { w: 20, h: 3 }, 12)).toEqual({ x: 0, y: 0, w: 12, h: 3 });
  });

  it('隙間があればそこを埋める', () => {
    const occupied: GridRect[] = [
      { x: 0, y: 0, w: 4, h: 2 },
      { x: 8, y: 0, w: 4, h: 2 }
    ];
    expect(findFreeSlot(occupied, { w: 4, h: 2 }, 12)).toEqual({ x: 4, y: 0, w: 4, h: 2 });
  });
});

describe('groupContentRows', () => {
  it('ウィジェットの最下端を返す', () => {
    const group = makeGroup('g1', { x: 0, y: 0, w: 12, h: 6 }, [
      makeWidget('w1', { x: 0, y: 0, w: 4, h: 2 }),
      makeWidget('w2', { x: 4, y: 3, w: 4, h: 5 })
    ]);
    expect(groupContentRows(group)).toBe(8);
  });

  it('ウィジェットが 0 件なら 1', () => {
    expect(groupContentRows(makeGroup('g1', { x: 0, y: 0, w: 12, h: 6 }))).toBe(1);
  });
});

describe('flattenForNarrow', () => {
  const body = {
    groups: [
      makeGroup('right', { x: 6, y: 0, w: 6, h: 4 }),
      makeGroup('bottom', { x: 0, y: 4, w: 12, h: 4 }),
      makeGroup('left', { x: 0, y: 0, w: 6, h: 4 })
    ]
  };

  it('グループを y 昇順 → 同値なら x 昇順に並べる', () => {
    expect(flattenForNarrow(body).map((g) => g.group.id)).toEqual(['left', 'right', 'bottom']);
  });

  it('グループ内のウィジェットも y → x の順に並べる', () => {
    const group = makeGroup('g1', { x: 0, y: 0, w: 12, h: 8 }, [
      makeWidget('b', { x: 6, y: 0, w: 6, h: 2 }),
      makeWidget('c', { x: 0, y: 2, w: 6, h: 2 }),
      makeWidget('a', { x: 0, y: 0, w: 6, h: 2 })
    ]);
    const result = flattenForNarrow({ groups: [group] });
    expect(result[0].widgets.map((w) => w.id)).toEqual(['a', 'b', 'c']);
  });

  it('入力の配列を破壊しない', () => {
    const widgets = [
      makeWidget('b', { x: 6, y: 0, w: 6, h: 2 }),
      makeWidget('a', { x: 0, y: 0, w: 6, h: 2 })
    ];
    const input = {
      groups: [makeGroup('right', { x: 6, y: 0, w: 6, h: 4 }, widgets), body.groups[2]]
    };
    flattenForNarrow(input);
    expect(input.groups.map((g) => g.id)).toEqual(['right', 'left']);
    expect(input.groups[0].widgets.map((w) => w.id)).toEqual(['b', 'a']);
  });

  it('ウィジェットが 0 件のグループも残す（見出しを出すかは呼び出し側の判断）', () => {
    const result = flattenForNarrow(body);
    expect(result).toHaveLength(3);
    expect(result[0].widgets).toEqual([]);
  });
});

describe('toRglLayout / fromRglLayout', () => {
  it('id + GridRect の配列を RGL の Layout に変換する', () => {
    const items = [
      { id: 'g1', layout: { x: 0, y: 0, w: 6, h: 4 } },
      { id: 'g2', layout: { x: 6, y: 0, w: 6, h: 4 } }
    ];
    expect(toRglLayout(items)).toEqual([
      { i: 'g1', x: 0, y: 0, w: 6, h: 4 },
      { i: 'g2', x: 6, y: 0, w: 6, h: 4 }
    ]);
  });

  it('小数を丸める（zod の .int() で弾かれないようにする）', () => {
    const map = fromRglLayout([{ i: 'g1', x: 2.4, y: 3.6, w: 5.5, h: 4.2 }]);
    expect(map.get('g1')).toEqual({ x: 2, y: 4, w: 6, h: 4 });
  });

  it('負の x/y を 0 にクランプする', () => {
    const map = fromRglLayout([{ i: 'g1', x: -3, y: -1, w: 4, h: 2 }]);
    expect(map.get('g1')).toEqual({ x: 0, y: 0, w: 4, h: 2 });
  });

  it('w/h の下限は 1', () => {
    const map = fromRglLayout([{ i: 'g1', x: 0, y: 0, w: 0, h: -2 }]);
    expect(map.get('g1')).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });

  it('id をキーにした Map を返す', () => {
    const map = fromRglLayout([
      { i: 'g1', x: 0, y: 0, w: 4, h: 2 },
      { i: 'g2', x: 4, y: 0, w: 4, h: 2 }
    ]);
    expect(map.size).toBe(2);
    expect(map.get('g2')).toEqual({ x: 4, y: 0, w: 4, h: 2 });
  });
});

describe('レイアウト定数', () => {
  it('キャンバスはページ側がガターを持つので自身のパディングは 0', () => {
    expect(CANVAS_MARGIN).toBe(8);
    expect(CANVAS_PADDING).toBe(0);
    expect(GROUP_MARGIN).toBe(6);
    expect(GROUP_PADDING).toBe(8);
    expect(NARROW_BREAKPOINT).toBe(640);
  });
});
