/**
 * ダウンロードモーダルの選択状態を URL クエリ `items` に組み立てる。
 *
 * 直リンク（`<a download>`）でブラウザの DL マネージャに渡す方式なので、
 * 選択内容は GET のクエリに乗せる必要がある。連番を範囲へ畳むのはここの責務で、
 * 受け取って検証するのはサーバー側（`server/helpers/download/downloadSelection.ts`）。
 * 組み立てと解析で向きが違うため、共通化はしていない。
 */

/** 作品IDごとの、選択された fileIndex の集合。挿入順がそのまま zip の並び順になる */
export type DownloadSelectionState = Map<number, Set<number>>;

export function countSelectedFiles(state: DownloadSelectionState): number {
  let total = 0;
  for (const indexes of state.values()) total += indexes.size;
  return total;
}

/**
 * `1:*|2:0-3,7` 形式へ組み立てる。
 * 全ファイルが選ばれている作品は `*` に畳んで URL を短く保つ。
 */
export function buildSelectionParam(
  state: DownloadSelectionState,
  totals: Map<number, number>
): string {
  const parts: string[] = [];
  for (const [contentId, indexes] of state) {
    if (indexes.size === 0) continue;
    const total = totals.get(contentId);
    if (total !== undefined && indexes.size === total) {
      parts.push(`${contentId}:*`);
      continue;
    }
    parts.push(`${contentId}:${compressRanges([...indexes].sort((a, b) => a - b))}`);
  }
  return parts.join('|');
}

/** 昇順の添字列を `0-3,7` の形に畳む */
function compressRanges(sorted: number[]): string {
  const tokens: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  const flush = () => {
    tokens.push(start === prev ? `${start}` : `${start}-${prev}`);
  };
  for (const index of sorted.slice(1)) {
    if (index === prev + 1) {
      prev = index;
      continue;
    }
    flush();
    start = index;
    prev = index;
  }
  flush();
  return tokens.join(',');
}
