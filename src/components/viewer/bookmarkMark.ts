export type BookmarkMarkState =
  | { kind: 'none' }
  | { kind: 'full' }
  | { kind: 'partial'; topLeft: boolean; topRight: boolean };

/**
 * 現在表示ページ群のブックマーク状態を3値で解決する。
 *
 * - none    : 未登録（アイコン素のまま）
 * - full    : 全体登録済み（単ページ1件 or 見開き両側）→ 塗りつぶしアイコン
 * - partial : 見開き片側のみ → 該当コーナー(topLeft/topRight)にドット
 *
 * 左右判定は ViewerSpreadSelectMenu と同方式:
 *   displayPages = rtl ? [...pages].reverse() : [...pages]
 *   [left, right] = displayPages
 */
export function resolveBookmarkMark(
  currentPages: readonly number[],
  direction: 'ltr' | 'rtl' | 'ttb' | undefined,
  isMarked: (page: number) => boolean
): BookmarkMarkState {
  if (currentPages.length === 0) return { kind: 'none' };

  if (currentPages.length === 1) {
    return isMarked(currentPages[0]) ? { kind: 'full' } : { kind: 'none' };
  }

  // 見開き: displayPages の [0]=left, [1]=right
  const displayPages = direction === 'rtl' ? [...currentPages].reverse() : [...currentPages];
  const [left, right] = displayPages;
  const leftMarked = left !== undefined && isMarked(left);
  const rightMarked = right !== undefined && isMarked(right);

  if (leftMarked && rightMarked) return { kind: 'full' };
  if (!leftMarked && !rightMarked) return { kind: 'none' };
  return { kind: 'partial', topLeft: leftMarked, topRight: rightMarked };
}
