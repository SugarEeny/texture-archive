import type { ComicInfoTocEntry } from '../types/comicInfo';

/**
 * 現在ページを含む章の開始ページを返す。ComicInfo の Page 要素順は保証されないので
 * 並び順に依存せず「currentPage 以下で最大の page」で判定する。
 */
export function activeTocPage(toc: ComicInfoTocEntry[], currentPage: number): number | null {
  let active: number | null = null;
  for (const entry of toc) {
    if (entry.page <= currentPage && (active === null || entry.page > active)) {
      active = entry.page;
    }
  }
  return active;
}
