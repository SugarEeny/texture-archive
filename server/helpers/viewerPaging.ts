import path from 'path';
import { toAbsoluteContentPath } from './storage/contentStorage';

export type ViewerContentLike = {
  contentTypeId: string;
  path: string | null;
  contentFiles: Array<{
    fileIndex: number;
    fileName: string | null;
    length: number | null;
  }>;
};

export type PageLocation = {
  fileIndex: number;
  entryIndex: number | null;
  absolutePath: string;
  isPdf?: boolean;
};

/** ContentFile[0] が .pdf であれば PDF-backed コンテンツと判定する */
export function isPdfBackedContent(content: ViewerContentLike): boolean {
  return content.contentFiles[0]?.fileName?.toLowerCase().endsWith('.pdf') ?? false;
}

export const VIEWABLE_CONTENT_TYPES = ['manga', 'cg', 'image'] as const;
type ViewableContentType = (typeof VIEWABLE_CONTENT_TYPES)[number];

export function isViewableContentType(id: string): id is ViewableContentType {
  return (VIEWABLE_CONTENT_TYPES as readonly string[]).includes(id);
}

function sortByFileIndex<T extends { fileIndex: number }>(files: T[]): T[] {
  return [...files].sort((a, b) => a.fileIndex - b.fileIndex);
}

export function computeTotalPages(content: ViewerContentLike): number {
  if (!isViewableContentType(content.contentTypeId)) return 0;
  // PDF は 1 ファイルに N ページ（length に pdfinfo 由来のページ数が入る）
  if (isPdfBackedContent(content)) {
    const sorted = sortByFileIndex(content.contentFiles);
    return sorted[0]?.length ?? 0;
  }
  if (content.contentTypeId === 'image') return content.contentFiles.length;
  const sorted = sortByFileIndex(content.contentFiles);
  return sorted[0]?.length ?? 0;
}

export function resolvePageLocation(
  content: ViewerContentLike,
  pageNumber: number,
  dataDir: string
): PageLocation {
  if (!isViewableContentType(content.contentTypeId)) {
    throw new Error(`Unsupported contentTypeId for viewer: ${content.contentTypeId}`);
  }
  if (!content.path) throw new Error('Content.path is null');
  if (!Number.isInteger(pageNumber) || pageNumber < 1) {
    throw new Error(`pageNumber must be a positive integer (got ${pageNumber})`);
  }
  const total = computeTotalPages(content);
  if (pageNumber > total) {
    throw new Error(`pageNumber ${pageNumber} exceeds totalPages ${total}`);
  }
  const sorted = sortByFileIndex(content.contentFiles);
  const absContentPath = toAbsoluteContentPath(dataDir, content.path);

  // PDF は単一ファイルに N ページ（CBZ と同じ「コンテナ」モデル）
  if (isPdfBackedContent(content)) {
    const f = sorted[0];
    if (!f?.fileName) throw new Error('Missing pdf fileName at fileIndex 0');
    return {
      fileIndex: 0,
      entryIndex: pageNumber - 1,
      absolutePath: path.join(absContentPath, f.fileName),
      isPdf: true
    };
  }

  if (content.contentTypeId === 'image') {
    const f = sorted[pageNumber - 1];
    if (!f?.fileName) throw new Error(`Missing fileName at fileIndex slot ${pageNumber - 1}`);
    return {
      fileIndex: f.fileIndex,
      entryIndex: null,
      absolutePath: path.join(absContentPath, f.fileName)
    };
  }

  // manga / cg
  const f = sorted[0];
  if (!f?.fileName) throw new Error('Missing cbz fileName at fileIndex 0');
  return {
    fileIndex: 0,
    entryIndex: pageNumber - 1,
    absolutePath: path.join(absContentPath, f.fileName)
  };
}
