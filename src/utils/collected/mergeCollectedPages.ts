/**
 * 責務: 取り直した複数ページの行を、id 重複なく順序を保って 1 本に連結する
 * 利用元: useCollectedList（reloadInPlace / loadMore）
 * 注意: ページをまたいで同じ行が現れる（取り直し中に先頭へ新着が入って境界がずれる）ことがあるので、
 *       先に現れた方を残す。
 */
export function mergeCollectedPages<T extends { id: number }>(
  pages: readonly (readonly T[])[]
): T[] {
  const seen = new Set<number>();
  const merged: T[] = [];
  for (const page of pages) {
    for (const row of page) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      merged.push(row);
    }
  }
  return merged;
}
