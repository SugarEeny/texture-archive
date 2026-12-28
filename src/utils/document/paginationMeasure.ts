// ページ格子の計算とオフセット↔ページ対応の二分探索。
// DOM 測定（Range.getClientRects）はフック側で probe 関数として注入する契約にし、
// このモジュール自体はレイアウト非依存の純関数として保つ。

/** ページ間ギャップ（px）。ページ格子 = extent + gap。スワイプの追従距離もこれを含む */
export const DOCUMENT_PAGE_GAP = 40;

export interface PageGeometry {
  /** ページ1枚分の進行方向サイズ（横書き=viewport幅 / 縦書き=viewport高さ） */
  extent: number;
  /** ページ間ギャップ（column-gap） */
  gap: number;
}

/** multicol コンテナの scroll 全長からページ数を求める。サブピクセル誤差は round で吸収 */
export function pageCountFromScrollExtent(scrollExtent: number, geo: PageGeometry): number {
  return Math.max(1, Math.round((scrollExtent + geo.gap) / (geo.extent + geo.gap)));
}

/** コンテナ原点からの進行方向座標をページ index に変換する */
export function pageIndexFromPosition(position: number, geo: PageGeometry): number {
  return Math.max(0, Math.floor(position / (geo.extent + geo.gap)));
}

/**
 * nav.page を実測済みページ数に対して解決する。**負値は「末尾から数えたページ」の予約**（-1 = 最終ページ）。
 *
 * 前チャンクへ戻るとき、そのチャンクのページ数は実測後にしか分からない。prev() は
 * `page: localPage - step` を置いてここで確定させる（単ページの 0-1=-1 は見開きの 0-2=-2 の特殊ケース）。
 */
export function resolveReservedPage(navPage: number, pages: number): number {
  return Math.max(0, navPage < 0 ? pages + navPage : Math.min(navPage, pages - 1));
}

/**
 * scroll 全長がページ格子（N × extent + (N-1) × gap）に整合しているか検証する。
 * ブラウザの multicol 実装が破綻した場合（Safari の vertical-rl 罠など）の検出に使い、
 * false ならフォールバックレイアウトへ切り替える。
 */
export function isPageGridAligned(
  scrollExtent: number,
  geo: PageGeometry,
  tolerancePx = 2
): boolean {
  const pages = pageCountFromScrollExtent(scrollExtent, geo);
  const expected = pages * geo.extent + (pages - 1) * geo.gap;
  return Math.abs(scrollExtent - expected) < tolerancePx;
}

/**
 * チャンク内ローカルページの先頭グローバルオフセットを二分探索で求める。
 * probe はオフセット→ローカルページの単調非減少関数（DOM 測定を包んだもの）。
 * 範囲内に該当ページが無ければ null。
 */
export function firstOffsetOfPage(
  page: number,
  range: { startOffset: number; endOffset: number },
  probe: (offset: number) => number
): number | null {
  let lo = range.startOffset;
  let hi = range.endOffset - 1;
  if (hi < lo || probe(hi) < page) return null;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (probe(mid) >= page) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}
