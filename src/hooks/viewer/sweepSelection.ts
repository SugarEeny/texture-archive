/**
 * 責務: ギャラリー「属性」タブの「ドラッグでページを選択する」（スイープ選択）で使う純関数群。
 *       サムネ要素から data-page を読む / アンカー〜現在位置の範囲を計算する / 範囲が動いた
 *       ときの差分（新しく入ったページ・外れたページ）を求める、の3系統を持つ。
 * 利用元: useSweepSelection（DOM リスナから呼ぶ）
 * 依存: なし
 * 注意: DOM 状態を読むだけで副作用は持たない。イベント配線・ジェスチャ状態は useSweepSelection 側の責務。
 */

/** スイープ開始とみなす移動量（px）。gestureCore の TAP_THRESHOLD(10) とは別物:
 *  タップ判定ではなく「意図的な移動」の検出で、小さいほど追従が良い */
export const SWEEP_START_PX = 4;

/** 選択範囲（昇順、両端含む） */
export interface PageRange {
  readonly lo: number;
  readonly hi: number;
}

/** lo..hi の連番（lo > hi なら空） */
function span(lo: number, hi: number): number[] {
  const pages: number[] = [];
  for (let p = lo; p <= hi; p += 1) pages.push(p);
  return pages;
}

/** 要素（またはその祖先）の data-page（1 始まり）を読む。無ければ null */
export function pageFromElement(el: Element | null): number | null {
  const target = el?.closest('[data-page]');
  if (!target) return null;
  const raw = target.getAttribute('data-page');
  if (raw === null) return null;
  const page = Number(raw);
  if (!Number.isInteger(page) || page < 1) return null;
  return page;
}

/** a〜b の連番（常に昇順）。a === b なら [a] */
export function pagesBetween(a: number, b: number): number[] {
  return span(Math.min(a, b), Math.max(a, b));
}

/** アンカー（固定端）と現在位置から昇順の範囲を作る */
export function rangeOf(anchor: number, current: number): PageRange {
  return { lo: Math.min(anchor, current), hi: Math.max(anchor, current) };
}

/**
 * prev → next で範囲が動いたときの差分。
 * entering = next のうち prev に無かった分、leaving = prev のうち next から外れた分。
 * prev が null（まだ範囲が無い＝ジェスチャ成立の瞬間）なら next 全体が entering。
 * prev/next が重ならない場合も同じ式でそのまま成立する（各 span が空になるだけ）。
 */
export function rangeDiff(
  prev: PageRange | null,
  next: PageRange
): { entering: number[]; leaving: number[] } {
  if (prev === null) {
    return { entering: span(next.lo, next.hi), leaving: [] };
  }
  const entering = [
    ...span(next.lo, Math.min(next.hi, prev.lo - 1)),
    ...span(Math.max(next.lo, prev.hi + 1), next.hi)
  ];
  const leaving = [
    ...span(prev.lo, Math.min(prev.hi, next.lo - 1)),
    ...span(Math.max(prev.lo, next.hi + 1), prev.hi)
  ];
  return { entering, leaving };
}
