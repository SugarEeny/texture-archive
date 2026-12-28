import type {
  DashboardBody,
  DashboardFitMode,
  DashboardGroup,
  DashboardWidget,
  GridRect
} from '../types/dashboard';

/**
 * ダッシュボードのレイアウト計算（純粋関数）。
 *
 * ダッシュボードは react-grid-layout を入れ子にした2層構造で、
 * 外側グリッド = キャンバス（アイテムはグループのみ）、
 * 内側グリッド = グループの中（アイテムはウィジェット、座標はグループ相対）。
 * DOM も RGL も参照しないため、ここは全てテストで固められる。
 */

// ============================================
// 定数
// ============================================

export const CANVAS_MARGIN = 8;
/** ページ側がガターを持つのでキャンバス自身は 0 */
export const CANVAS_PADDING = 0;
export const GROUP_MARGIN = 6;
export const GROUP_PADDING = 8;
/** これ未満の幅はスマホ扱いにして1列展開する。編集も無効化する */
export const NARROW_BREAKPOINT = 640;

/** コンテナ高さが 0 の初回レンダリングでも行が潰れないための下限 */
const MIN_CANVAS_ROW_HEIGHT = 8;
/** グループが極端に細くてもセルが消えないための下限 */
const MIN_GROUP_CELL = 1;

// ============================================
// キャンバス
// ============================================

export interface CanvasMetricsInput {
  fitMode: DashboardFitMode;
  /** fitMode='scroll' のときに使う px */
  rowHeight: number;
  /** fitMode='fit' のときの行数 */
  rows: number;
  /** キャンバスに使える高さ(px) */
  containerHeight: number;
  /** アイテム間の余白(px)。縦方向 */
  margin: number;
  /** コンテナ内側の余白(px)。上下それぞれ */
  containerPadding: number;
}

export interface CanvasMetrics {
  rowHeight: number;
  /** RGL の gridConfig.maxRows に渡す。scroll は制限なし */
  maxRows: number;
}

/**
 * キャンバスの行高と行数上限を決める。
 * 'scroll' は行高 px 固定で縦に伸びる（クイックアクセス用途）、
 * 'fit' は行数を決めて行高を逆算し全体を1画面に収める（フォトフレーム用途）。
 */
export function resolveCanvasMetrics(input: CanvasMetricsInput): CanvasMetrics {
  if (input.fitMode === 'scroll') {
    return { rowHeight: input.rowHeight, maxRows: Number.POSITIVE_INFINITY };
  }
  // rows=0 を割り算に渡すと Infinity になり RGL 側が壊れるため 1 に丸める
  const rows = input.rows > 0 ? input.rows : 1;
  const usable = input.containerHeight - input.containerPadding * 2 - input.margin * (rows - 1);
  const rowHeight = Math.max(MIN_CANVAS_ROW_HEIGHT, Math.floor(usable / rows));
  return { rowHeight, maxRows: rows };
}

// ============================================
// グループ内グリッド
// ============================================

export interface GroupMetricsInput {
  /** グループの内容領域の幅(px) */
  groupWidth: number;
  /** グループの内容領域の高さ(px)。見出し行を除いた、内側グリッドに使える高さ */
  groupHeight: number;
  /** 横の分解能。6 | 12 | 24 */
  innerCols: number;
  /** 縦の分解能 */
  innerRows: number;
  margin: number;
  containerPadding: number;
}

export interface GroupMetrics {
  colWidth: number;
  rowHeight: number;
}

/**
 * グループ内グリッドのセル寸法。**幅も高さもグループの箱から逆算する**ので、
 * 中身は常にグループをちょうど埋め、はみ出して切れることが原理的に起きない
 * （キャンバスの fit モードと同じ考え方）。
 *
 * 当初はセルを正方（rowHeight = colWidth）にして「グループのリサイズで中身が等比スケール」を
 * 狙ったが、それだとグループの高さと中身が必要とする高さが独立に決まり、どうリサイズしても
 * 一致せず中身が切れる。実機で踏んで方針を変えた。
 */
export function resolveGroupMetrics(input: GroupMetricsInput): GroupMetrics {
  const cols = input.innerCols > 0 ? input.innerCols : 1;
  const rows = input.innerRows > 0 ? input.innerRows : 1;
  const usableW = input.groupWidth - input.containerPadding * 2 - input.margin * (cols - 1);
  const usableH = input.groupHeight - input.containerPadding * 2 - input.margin * (rows - 1);
  return {
    colWidth: Math.max(MIN_GROUP_CELL, Math.floor(usableW / cols)),
    rowHeight: Math.max(MIN_GROUP_CELL, Math.floor(usableH / rows))
  };
}

/**
 * 狭幅で1列展開へ切り替えるか。
 *
 * `window.innerWidth` ではなくキャンバスの実測幅で判定する。サイドバーの開閉や編集ドロワーの
 * 押し出しで、同じ端末でもキャンバスに使える幅は変わるため。
 *
 * forceGrid（fit モード＝フォトフレーム用途）は狭幅でも展開せず、縮小したグリッドのまま出す。
 */
export function shouldUseNarrowList(canvasWidth: number, forceGrid: boolean): boolean {
  if (forceGrid) return false;
  // 0 は「まだ測れていない」。ここで true にすると初回に1列で描いてからグリッドへ跳ねる
  if (canvasWidth <= 0) return false;
  return canvasWidth < NARROW_BREAKPOINT;
}

/**
 * 「いま編集の焦点になっているグループか」。グループ自身の選択だけでなく、
 * **中のウィジェットを選んでいる場合も真** — 設定中のグループが他の下に潜ると触れなくなるため。
 */
export function isGroupActive(group: DashboardGroup, selectedId: string | null): boolean {
  return selectedId === group.id || group.widgets.some((widget) => widget.id === selectedId);
}

/** 方眼を内容の下に何行ぶん余分に敷くか。ここへ引っ張って置ける、と見せるための余白 */
export const GUIDE_SPARE_ROWS = 4;

/** body が今使っている行数（最下端）。0件なら 0 */
export function bodyContentRows(body: DashboardBody): number {
  let rows = 0;
  for (const group of body.groups) {
    const edge = group.layout.y + group.layout.h;
    if (edge > rows) rows = edge;
  }
  return rows;
}

/**
 * 方眼を何行ぶん敷くか。fit は行数そのもの、scroll は「今の内容 + 余白ぶん」。
 *
 * **実測高さから逆算しない**。以前は scroll のとき measured height ÷ 行ピッチで出していたが、
 * ResizeObserver の計測を1回でも取りこぼすと高さが 0 のままになり、罫線が丸ごと消える。
 * 実機で「編集していると罫線が出ない / resize を投げると直る」形で発生した。
 * body から出せば計測に依存せず、常に決まった行数が引ける。
 */
export function resolveGuideRows(body: DashboardBody, maxRows: number): number {
  if (Number.isFinite(maxRows)) return Math.max(0, Math.floor(maxRows));
  return bodyContentRows(body) + GUIDE_SPARE_ROWS;
}

/**
 * キャンバスの方眼を出すか。
 *
 * **何も選んでいないときだけ出す**。何かを選んでいる間はそのグループが内側の方眼を出すので、
 * 両方敷くと粗さの違う格子が重なって、どちらの分解能を見ているのか分からなくなる。
 * 「今この瞬間に効いている分解能」を1つだけ見せるための排他。
 */
export function shouldShowCanvasGuides(isEditing: boolean, selectedId: string | null): boolean {
  return isEditing && selectedId === null;
}

// ============================================
// 矩形の配置
// ============================================

/** 2つの矩形が重なるか。辺が接するだけ（a.x + a.w === b.x）は重ならない扱い */
export function rectsOverlap(a: GridRect, b: GridRect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** 既存アイテムの最下端（= 何も置かれていないことが確実な y） */
function bottomOf(occupied: readonly GridRect[]): number {
  let bottom = 0;
  for (const rect of occupied) {
    const edge = rect.y + rect.h;
    if (edge > bottom) bottom = edge;
  }
  return bottom;
}

/**
 * 新しいアイテムを置ける空き位置を左上から探す。
 * y=0 から下へ、各行では x=0 から右へ走査し、既存のどれとも重ならない最初の位置を返す。
 * 最下端まで来れば必ず空いているので、走査はそこで打ち切ってよい。
 */
export function findFreeSlot(
  occupied: readonly GridRect[],
  size: { w: number; h: number },
  cols: number
): GridRect {
  const w = Math.min(size.w, cols);
  const h = size.h;
  const bottom = bottomOf(occupied);
  for (let y = 0; y <= bottom; y++) {
    for (let x = 0; x <= cols - w; x++) {
      const candidate = { x, y, w, h };
      if (!occupied.some((rect) => rectsOverlap(candidate, rect))) return candidate;
    }
  }
  // cols < w など走査が空回りした場合の保険。最下端に積む
  return { x: 0, y: bottom, w, h };
}

/**
 * グループ内のウィジェットが必要とする行数。
 * 「グループの高さを中身に合わせる」ボタンで使う。0 件でも潰れないよう最低 1 行。
 */
export function groupContentRows(group: DashboardGroup): number {
  let rows = 0;
  for (const widget of group.widgets) {
    const edge = widget.layout.y + widget.layout.h;
    if (edge > rows) rows = edge;
  }
  return rows > 0 ? rows : 1;
}

// ============================================
// 狭幅（スマホ）への1列展開
// ============================================

export interface NarrowGroup {
  group: DashboardGroup;
  widgets: DashboardWidget[];
}

/** 読む順（上から下、同じ行なら左から右）に並べる比較関数 */
const byReadingOrder = (a: { layout: GridRect }, b: { layout: GridRect }): number =>
  a.layout.y - b.layout.y || a.layout.x - b.layout.x;

/**
 * 狭幅では2次元配置をやめて1列に展開する。並び順だけを担い、
 * 見出しを出すかどうかは呼び出し側が group.title で判断する
 * （ウィジェット 0 件でも見出しがあるなら残したいので、グループ単位のまま返す）。
 * sort は破壊的なので、body 側の配列には触れずコピーしてから並べ替える。
 */
export function flattenForNarrow(body: DashboardBody): NarrowGroup[] {
  return [...body.groups].sort(byReadingOrder).map((group) => ({
    group,
    widgets: [...group.widgets].sort(byReadingOrder)
  }));
}

// ============================================
// RGL との相互変換
// ============================================

export interface RglItem {
  i: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** GridRect + id の配列 → RGL の Layout */
export function toRglLayout(items: readonly { id: string; layout: GridRect }[]): RglItem[] {
  return items.map(({ id, layout }) => ({
    i: id,
    x: layout.x,
    y: layout.y,
    w: layout.w,
    h: layout.h
  }));
}

/**
 * RGL の onLayoutChange が返す Layout → id → GridRect の Map。
 * RGL は小数を返すことがあり、そのまま保存すると zod の .int() で弾かれるため
 * 丸めと下限クランプをここで済ませる。
 */
export function fromRglLayout(layout: readonly RglItem[]): Map<string, GridRect> {
  const map = new Map<string, GridRect>();
  for (const item of layout) {
    map.set(item.i, {
      x: Math.max(0, Math.round(item.x)),
      y: Math.max(0, Math.round(item.y)),
      w: Math.max(1, Math.round(item.w)),
      h: Math.max(1, Math.round(item.h))
    });
  }
  return map;
}
