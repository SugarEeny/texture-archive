/**
 * 責務: 差分グループ（作品内の同じ絵の表情・服・文字違いのページの束）を扱う純関数群。
 *       ページの同一性は `{contentId, page}`（別バリアントの同じページ番号は別物）。
 * 利用元: ビューアーの差分グループ UI（一覧・ページ内の前後移動・見出しラベル）
 * 依存: types/diffGroups の DiffGroupPageRef（型のみ）
 * 注意: `groupNo` は PUT がグループを名指しする識別子で、GET は保存値のまま返す
 *       （欠番あり・0 始まり）。**見出しの番号には groupNo を使わず、配列の index + 1
 *       を使うこと**（欠番のある番号をそのまま出すと利用者に「歯抜け」に見える）。
 */
import type { DiffGroupPageRef } from '../types/diffGroups';

export type DiffGroupLike = { groupNo: number; pages: DiffGroupPageRef[] };

/** Map / Set の鍵にする文字列 */
export function diffPageKey(ref: DiffGroupPageRef): string {
  return `${ref.contentId}:${ref.page}`;
}

/** ページが属するグループを返す。無ければ null */
export function findDiffGroupOf(
  groups: readonly DiffGroupLike[],
  contentId: number,
  page: number
): DiffGroupLike | null {
  for (const group of groups) {
    if (group.pages.some((p) => p.contentId === contentId && p.page === page)) return group;
  }
  return null;
}

/** グループ内の位置（0 始まり）。属さなければ -1 */
export function indexInGroup(group: DiffGroupLike, contentId: number, page: number): number {
  return group.pages.findIndex((p) => p.contentId === contentId && p.page === page);
}

/**
 * グループ内の前後のページ。`delta` は +1（次）/ -1（前）。
 * 端では循環せずクランプして null を返す（属さないページを渡した場合も null）。
 */
export function neighborInGroup(
  group: DiffGroupLike,
  contentId: number,
  page: number,
  delta: 1 | -1
): DiffGroupPageRef | null {
  const idx = indexInGroup(group, contentId, page);
  if (idx === -1) return null;
  const next = idx + delta;
  if (next < 0 || next >= group.pages.length) return null;
  return group.pages[next];
}

/** 指定作品のページのうちグループに属するもの（ページ番号の Set）。「グループ外のページ」の導出に使う */
export function groupedPagesOf(groups: readonly DiffGroupLike[], contentId: number): Set<number> {
  const pages = new Set<number>();
  for (const group of groups) {
    for (const p of group.pages) {
      if (p.contentId === contentId) pages.add(p.page);
    }
  }
  return pages;
}

/** 全グループのページ数合計（状態行の「N 組 / M 枚」の M） */
export function countGroupedPages(groups: readonly DiffGroupLike[]): number {
  let total = 0;
  for (const group of groups) total += group.pages.length;
  return total;
}

/**
 * 見出し用のページ範囲「p.3〜p.14」。全ページが同じ contentId のときだけ返す
 * （複数メンバーが混ざるとページ番号が作品ごとに違うため範囲に意味が無く、null にする）。
 * ページ 1 枚だけなら「p.3」。空のグループも null。
 */
export function pageRangeLabel(group: DiffGroupLike): string | null {
  if (group.pages.length === 0) return null;
  const firstContentId = group.pages[0].contentId;
  let min = group.pages[0].page;
  let max = group.pages[0].page;
  for (const p of group.pages) {
    if (p.contentId !== firstContentId) return null;
    if (p.page < min) min = p.page;
    if (p.page > max) max = p.page;
  }
  return min === max ? `p.${min}` : `p.${min}〜p.${max}`;
}

/**
 * グループのページが 2 つ以上の作品（本体と別バリアント）にまたがるか。
 * サムネにバリアント名のラベルを出すかの判定に使う。家族のメンバー数（memberContentIds）で
 * 判定すると、音声だけのバリアントのようにページを持たないメンバーがいるだけで全サムネに
 * 「main」が付く（実機で発覚）
 */
export function spansMultipleContents(groups: readonly DiffGroupLike[]): boolean {
  let first: number | null = null;
  for (const group of groups) {
    for (const page of group.pages) {
      if (first === null) first = page.contentId;
      else if (page.contentId !== first) return true;
    }
  }
  return false;
}
