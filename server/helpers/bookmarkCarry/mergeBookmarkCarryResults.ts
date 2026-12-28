import { BOOKMARK_CARRY_ITEMS_LIMIT, type BookmarkCarryResult } from './bookmarkCarryTypes';

/**
 * スロットごとの付け替え結果を 1 つに合算する。件数は足し算、items は上限までつなぐ。
 * 空配列（付け替えが一度も走らなかった）は null。
 */
export function mergeBookmarkCarryResults(
  results: readonly BookmarkCarryResult[]
): BookmarkCarryResult | null {
  if (results.length === 0) return null;
  const merged: BookmarkCarryResult = {
    carried: { sameName: 0, hash: 0, singleFile: 0 },
    deleted: 0,
    deletedItems: [],
    carriedItems: [],
    others: { carried: 0, deleted: 0 }
  };
  for (const r of results) {
    merged.carried.sameName += r.carried.sameName;
    merged.carried.hash += r.carried.hash;
    merged.carried.singleFile += r.carried.singleFile;
    merged.deleted += r.deleted;
    merged.others.carried += r.others.carried;
    merged.others.deleted += r.others.deleted;
    merged.deletedItems.push(...r.deletedItems);
    merged.carriedItems.push(...r.carriedItems);
  }
  merged.deletedItems = merged.deletedItems.slice(0, BOOKMARK_CARRY_ITEMS_LIMIT);
  merged.carriedItems = merged.carriedItems.slice(0, BOOKMARK_CARRY_ITEMS_LIMIT);
  return merged;
}
