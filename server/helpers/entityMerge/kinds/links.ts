/**
 * クリエイター / パブリッシャーの統合で「どのリンクを残し、どの sortOrder を割り当てるか」を
 * 決める純粋関数（DB に触れない）。CreatorLink / PublisherLink は同じ形
 * （id, url, sortOrder ほか）なので、この判定ロジックを両方で共有する。
 *
 * 実際の読み書き（Prisma 呼び出し）は各 `kinds/{creator,publisher}.ts` 側が持つ
 * （テーブル名を動的に組み立てないため、SQL 自体はここに置かない）。
 *
 * URL は保存時に `normalizeLinkUrl`（entityLinks.ts）で正規化済み（`new URL(...).toString()`）
 * なので、完全一致の文字列比較で重複判定できる（ここでは再正規化しない）。
 */

export interface MergeLinkRow {
  id: number;
  url: string;
  sortOrder: number;
}

export interface MergeLinkAssignment {
  id: number;
  sortOrder: number;
}

/**
 * to が既に持っている URL と完全一致する from のリンクは捨てる。
 * 残りは to の既存リンクの最大 sortOrder の後ろへ、from 内の元の並び順（sortOrder 昇順）で付ける。
 */
export function planLinkMerge(
  toLinks: readonly MergeLinkRow[],
  fromLinks: readonly MergeLinkRow[]
): MergeLinkAssignment[] {
  const existingUrls = new Set(toLinks.map((l) => l.url));

  let maxSortOrder = -1;
  for (const l of toLinks) {
    if (l.sortOrder > maxSortOrder) maxSortOrder = l.sortOrder;
  }

  const kept = fromLinks
    .filter((l) => !existingUrls.has(l.url))
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder);

  return kept.map((l, i) => ({ id: l.id, sortOrder: maxSortOrder + 1 + i }));
}
