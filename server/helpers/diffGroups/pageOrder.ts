import type { PageKey } from './types';

type Orderable = Pick<PageKey, 'fileIndex' | 'entryIndex'> & { memberIndex: number };

/**
 * 家族内のページの表示順。`(memberIndex, fileIndex, entryIndex ?? -1)` の辞書順で、
 * 本体のページ → バリアントの並び順 → ページ順になる。manga/cg は fileIndex が 0 固定で
 * entryIndex = ページ番号 - 1、image は fileIndex 昇順がページ順なので、ページ番号を
 * 解決しなくてもこの並びで揃う（グループ番号の順序付けと保存行の並びが同じ規則になる）。
 */
export function comparePageOrder(a: Orderable, b: Orderable): number {
  return (
    a.memberIndex - b.memberIndex ||
    a.fileIndex - b.fileIndex ||
    (a.entryIndex ?? -1) - (b.entryIndex ?? -1)
  );
}

/** Map / Set の鍵にする文字列。null の entryIndex は -1 として区別する */
export function pageKeyString(key: PageKey): string {
  return `${key.contentId}:${key.fileIndex}:${key.entryIndex ?? -1}`;
}
