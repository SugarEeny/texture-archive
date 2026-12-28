export type DocumentKind = 'txt' | 'epub';

export interface DocumentFileRef {
  fileIndex: number;
  fileName: string;
  kind: DocumentKind;
}

export function documentKindOf(fileName: string | null): DocumentKind | null {
  if (!fileName) return null;
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.txt')) return 'txt';
  if (lower.endsWith('.epub')) return 'epub';
  return null;
}

/**
 * コンテンツのファイル一覧から文章ビューアーで開けるファイルを探す。
 * 見つからなければ null（Web小説などファイル無し novel はビューアー対象外）。
 */
export function findDocumentFile(
  files: { fileIndex: number; fileName: string | null }[]
): DocumentFileRef | null {
  for (const f of files) {
    const kind = documentKindOf(f.fileName);
    if (kind && f.fileName) return { fileIndex: f.fileIndex, fileName: f.fileName, kind };
  }
  return null;
}
