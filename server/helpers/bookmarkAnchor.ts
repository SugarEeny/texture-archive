import { isViewableContentType, resolvePageLocation, type ViewerContentLike } from './viewerPaging';
import { listCbzImageNames } from './cbzReader';

export type BookmarkAnchorResult = {
  filePath: string | null;
  fileName: string | null;
  fileIndex: number;
};

/**
 * 明示された fileIndex でファイルアンカーを解決する（動画/音声専用）。
 * filePath = ContentFile.fileName（コンテナ識別）、fileName=null（エントリ不要）。
 * fileIndex が contentFiles に存在しない場合は null を返す。
 */
export function resolveFileAnchor(
  content: Pick<ViewerContentLike, 'contentFiles'>,
  fileIndex: number
): BookmarkAnchorResult | null {
  const cf = content.contentFiles.find((f) => f.fileIndex === fileIndex);
  if (!cf) return null;
  return { filePath: cf.fileName ?? null, fileName: null, fileIndex };
}

/**
 * ページアンカー情報を解決する（bookmark / progress / imageMeta 共用）。
 * ファイルアクセスエラーは握りつぶしてベストエフォートで返す。
 */
export async function resolvePageAnchor(
  content: ViewerContentLike,
  page: number,
  dataDir: string
): Promise<BookmarkAnchorResult> {
  if (!isViewableContentType(content.contentTypeId)) {
    // novel はページ概念を持たないため本文ファイル（fileIndex=0）をコンテナアンカーにする
    if (content.contentTypeId === 'novel') {
      const anchor = resolveFileAnchor(content, 0);
      if (anchor) return anchor;
    }
    return { filePath: null, fileName: null, fileIndex: 0 };
  }
  try {
    const loc = resolvePageLocation(content, page, dataDir);
    const cf = content.contentFiles.find((f) => f.fileIndex === loc.fileIndex);
    const filePath = cf?.fileName ?? null;
    const isCbzEntry = loc.entryIndex !== null && !loc.isPdf;
    let fileName: string | null = null;
    if (isCbzEntry && loc.entryIndex !== null) {
      try {
        const names = await listCbzImageNames(loc.absolutePath);
        fileName = names[loc.entryIndex] ?? null;
      } catch {
        // cbz 読み取り失敗はベストエフォートで null
      }
    }
    return { filePath, fileName, fileIndex: loc.fileIndex };
  } catch {
    return { filePath: null, fileName: null, fileIndex: 0 };
  }
}

/** @deprecated Use resolvePageAnchor */
export const resolveBookmarkAnchor = resolvePageAnchor;
