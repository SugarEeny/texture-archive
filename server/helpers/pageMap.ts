import { resolvePageLocation, type ViewerContentLike } from './viewerPaging';

/**
 * ページ番号は DB に持たず (fileIndex, entryIndex) で持つ。表示時に content ごとに
 * 逆引きする（`ContentPageAttribute` / 注釈 / 差分グループが共有する規則）。
 *
 * Map / 検索用の鍵。null の entryIndex は 'null' として区別する。
 */
export function pageMapKey(fileIndex: number, entryIndex: number | null): string {
  return `${fileIndex}:${entryIndex ?? 'null'}`;
}

/** ページ番号 → (fileIndex, entryIndex) キーの逆引き Map を構築する */
export function buildPageMap(
  content: ViewerContentLike,
  totalPages: number,
  dataDir: string
): Map<string, number> {
  const map = new Map<string, number>();
  for (let n = 1; n <= totalPages; n++) {
    try {
      const loc = resolvePageLocation(content, n, dataDir);
      map.set(pageMapKey(loc.fileIndex, loc.entryIndex), n);
    } catch {
      // ページ解決失敗はスキップ
    }
  }
  return map;
}
