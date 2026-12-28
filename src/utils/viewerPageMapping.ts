/**
 * サーバの server/helpers/viewerPaging.ts の resolvePageLocation と同じ対応
 * （fileIndex 順の n 番目のファイル = n ページ目 / 先頭ファイルが .pdf なら PDF コンテナ）。
 * 変えるときは両方を直す。
 *
 * 責務: ページ番号とファイルの対応を求めるための、ごく小さな共通の純関数群
 * 利用元: psdLayerTree.ts（findPsdPageNumbers）・viewerPageFile.ts（resolvePageFile）
 * 依存: なし
 * 注意: contentTypeId による分岐（image のみこの対応が成り立つ）は呼び出し側の責務。
 *       ここでは fileIndex の並び替えと pdf 判定・n 番目の取得だけを持つ
 */

/** fileIndex 順（昇順）に並べ替えた新しい配列。元の配列は変更しない */
export function sortFilesByIndex<T extends { fileIndex: number }>(files: readonly T[]): T[] {
  return [...files].sort((a, b) => a.fileIndex - b.fileIndex);
}

/** 先頭ファイル（fileIndex 最小）が .pdf（大文字小文字問わず）なら PDF コンテナと判定する */
export function isPdfBackedFiles<T extends { fileIndex: number; fileName: string | null }>(
  files: readonly T[]
): boolean {
  return sortFilesByIndex(files)[0]?.fileName?.toLowerCase().endsWith('.pdf') ?? false;
}

/** fileIndex 順に並べた n 番目（1 始まり）のファイル。無ければ undefined */
export function nthFileByIndex<T extends { fileIndex: number }>(
  files: readonly T[],
  n: number
): T | undefined {
  return sortFilesByIndex(files)[n - 1];
}
