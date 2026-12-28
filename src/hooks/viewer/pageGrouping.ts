import type { ViewerDirection, ViewerLayout } from '../../types/viewer';
import type { PageGroupHints } from './comicInfoHints';

export type PageGroup =
  | { kind: 'single'; page: number }
  | { kind: 'pair'; right: number; left: number };

export type PageMeta = { page: number; isWide: boolean };

/**
 * @param hints cbz 同梱 ComicInfo / DB ページ属性由来のヒント（省略時は従来の自動判定のみ）。
 *              forceSingle は isWide と OR 結合し、既存の判定を打ち消さない。
 *              forcePair は isWide の判定から除外し、横長でも見開き対象にする
 *              （forceSingle と forcePair が同じページに立つことは合成の構造上ない）。
 */
export function buildPageGroups(
  totalPages: number,
  metas: PageMeta[] | null,
  layout: ViewerLayout,
  hints?: PageGroupHints | null
): PageGroup[] {
  if (layout !== 'spread') {
    return Array.from({ length: totalPages }, (_, i) => ({ kind: 'single' as const, page: i + 1 }));
  }

  const wideSet = new Set<number>();
  if (metas) {
    for (const m of metas) {
      if (m.isWide) wideSet.add(m.page);
    }
  }
  if (hints) {
    for (const page of hints.forceSingle) wideSet.add(page);
    for (const page of hints.forcePair) wideSet.delete(page);
  }

  const groups: PageGroup[] = [];
  const coverPages = Math.min(hints?.coverPages ?? 1, totalPages);
  for (let p = 1; p <= coverPages; p++) {
    groups.push({ kind: 'single', page: p });
  }

  let i = coverPages + 1;
  while (i <= totalPages) {
    if (wideSet.has(i) || i === totalPages || wideSet.has(i + 1)) {
      groups.push({ kind: 'single', page: i });
      i += 1;
    } else {
      groups.push({ kind: 'pair', right: i, left: i + 1 });
      i += 2;
    }
  }

  return groups;
}

export function findGroupByPage(
  groups: PageGroup[],
  page: number
): { group: PageGroup; index: number } {
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    if (g.kind === 'single' && g.page === page) return { group: g, index: i };
    if (g.kind === 'pair' && (g.right === page || g.left === page)) return { group: g, index: i };
  }
  if (page <= (groups[0]?.kind === 'single' ? groups[0].page : 1)) {
    return { group: groups[0], index: 0 };
  }
  return { group: groups[groups.length - 1], index: groups.length - 1 };
}

export function groupHead(group: PageGroup): number {
  return group.kind === 'single' ? group.page : group.right;
}

export function getGroupPages(group: PageGroup): number[] {
  return group.kind === 'single' ? [group.page] : [group.right, group.left];
}

/**
 * 表示用に物理左→右の順でページを並べる。
 * rtl（右綴じ）は若いページが右に来るため反転する。ltr / ttb はそのまま。
 */
export function orderPagesForDisplay(
  pages: readonly number[],
  direction: ViewerDirection
): number[] {
  return direction === 'rtl' ? [...pages].reverse() : [...pages];
}

/**
 * 表示ページラベルを返す。見開きなら「2 - 3」、単ページなら「5」。
 */
export function formatPageLabel(displayPages: readonly number[]): string {
  return displayPages.join(' - ');
}
