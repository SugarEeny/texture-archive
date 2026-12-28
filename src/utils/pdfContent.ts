import type { ContentDetailFile } from '../types/ui';

/**
 * ContentDetail.files の先頭(fileIndex=0)が .pdf なら PDF-backed と判定する。
 * サーバ側 server/helpers/viewerPaging.ts の isPdfBackedContent と対応。
 * ContentDetail には archiveType が無いため fileName で判定する。
 */
export function isPdfBackedDetail(files: ContentDetailFile[] | undefined): boolean {
  if (!files || files.length === 0) return false;
  // 配列の並び順に依らず fileIndex=0 を探す
  const first = files.find((f) => f.fileIndex === 0) ?? files[0];
  return first?.fileName?.toLowerCase().endsWith('.pdf') ?? false;
}
