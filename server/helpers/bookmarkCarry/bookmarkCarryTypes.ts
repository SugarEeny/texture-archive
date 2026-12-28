/**
 * ブックマークの付け替え（上げ直し時）の共通型。
 * フロントが import type するので Node / zod に依存させない。
 */
export type BookmarkCarryOutcome = 'keep' | 'match' | 'delete';

export type BookmarkCarryReason =
  | 'kept'
  | 'same_name'
  | 'single_file'
  | 'hash'
  | 'hash_candidate'
  | 'no_counterpart'
  | 'hash_unmatched'
  | 'no_hash'
  | 'no_anchor';

export interface BookmarkCarryItem {
  contentId: number;
  bookmarkId: number;
  kind: string;
  fileIndex: number;
  positionStart: number;
  positionEnd: number | null;
  comment: string | null;
  outcome: BookmarkCarryOutcome;
  reason: BookmarkCarryReason;
}

export interface BookmarkCarryCounts {
  keep: number;
  match: number;
  delete: number;
}

export interface BookmarkCarryPreviewResponse {
  /** 自分の分のうち outcome !== 'keep'（消える → 絵で照合の順） */
  items: BookmarkCarryItem[];
  /** 自分 */
  counts: BookmarkCarryCounts;
  /** 他のユーザー */
  others: BookmarkCarryCounts;
}

export interface BookmarkCarryResult {
  /** kept は sameName に数える。位置が変わらなかったもの（keep）は数えない */
  carried: { sameName: number; hash: number; singleFile: number };
  deleted: number;
  /** 自分の分。上限 BOOKMARK_CARRY_ITEMS_LIMIT */
  deletedItems: BookmarkCarryItem[];
  /** 自分の分。上限 BOOKMARK_CARRY_ITEMS_LIMIT */
  carriedItems: BookmarkCarryItem[];
  others: { carried: number; deleted: number };
}

export const BOOKMARK_CARRY_ITEMS_LIMIT = 50;
