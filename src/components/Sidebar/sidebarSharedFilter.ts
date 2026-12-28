/**
 * サイドバーに出す行（ブックマークリスト・マイリスト・プレイリスト・ダッシュボード共通）。
 * 自分の分は常に、他人の共有は設定がオンのときだけ。
 * 未取得（null）の間は他人の行を出さない（オフにした人に一瞬出て消えるのを避ける）。
 */
export function filterSharedForSidebar<T extends { isOwner: boolean }>(
  items: readonly T[],
  showShared: boolean | null
): T[] {
  return items.filter((item) => item.isOwner || showShared === true);
}
