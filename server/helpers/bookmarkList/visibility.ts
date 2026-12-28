/**
 * 共有リストを持ち主以外が見るときの「見えない項目」の扱い。
 * 持ち主には hidden の行も残す（自分のリストの欠番が分かるように）が、
 * 他人にはコメント・位置・ファイル名ごと返さず、落とした数だけを伝える。
 * deleted は年齢制限に掛からない作品なので、持ち主と同じく欠番の行として残す。
 */
export function dropHiddenForViewer<T extends { unavailable: string | null }>(
  items: T[],
  isOwner: boolean
): { items: T[]; hiddenCount: number } {
  if (isOwner) return { items, hiddenCount: 0 };
  const kept = items.filter((i) => i.unavailable !== 'hidden');
  return { items: kept, hiddenCount: items.length - kept.length };
}
