import type { Content } from '../types/ui';

export interface CardActiveItem {
  id: number;
  contentTypeId: string;
  thumbnailUrl: string | null;
  title: string;
  progressPercent: number | null;
  positionPercent: number | null;
  isCompleted: boolean;
  lastReadPosition: number | null;
  lastReadFileIndex: number | null;
  currentFileLength: number | null;
  fileCount: number;
  files: {
    fileIndex: number;
    fileName: string | null;
    originalName?: string | null;
    length: number | null;
    position: number | null;
    isFinished: boolean;
    /** 音声の埋め込みタグ。表示は utils/audioTrackLabel 経由 */
    trackTitle?: string | null;
    trackArtist?: string | null;
  }[];
}

/**
 * カルーセル index に応じて「今表示中のアイテム」を本体/バリアントいずれかから解決する。
 * index=0 は常に本体(product)、index>0 は product.variantGroup[index] を参照する。
 */
export function resolveActiveItem(product: Content, index: number): CardActiveItem {
  if (index > 0 && product.variantGroup?.[index]) {
    const member = product.variantGroup[index];
    return {
      id: member.id,
      contentTypeId: member.contentTypeId,
      thumbnailUrl: member.thumbnailUrl,
      title: member.title,
      progressPercent: member.progressPercent,
      positionPercent: member.positionPercent,
      isCompleted: member.isCompleted,
      lastReadPosition: member.lastReadPosition,
      lastReadFileIndex: member.lastReadFileIndex,
      currentFileLength: member.currentFileLength,
      fileCount: member.fileCount,
      files: member.files
    };
  }

  return {
    id: product.id,
    contentTypeId: product.type,
    thumbnailUrl: product.thumbnailUrl ?? null,
    title: product.title,
    progressPercent: product.progressPercent,
    positionPercent: product.positionPercent,
    isCompleted: product.isCompleted,
    lastReadPosition: product.lastReadPosition,
    lastReadFileIndex: product.lastReadFileIndex,
    currentFileLength: product.currentFileLength,
    fileCount: product.fileCount,
    files: (product.files ?? []).map((f) => ({
      fileIndex: f.fileIndex,
      fileName: f.fileName,
      originalName: f.originalName,
      length: f.length,
      position: f.position ?? null,
      isFinished: f.isFinished ?? false,
      trackTitle: f.trackTitle,
      trackArtist: f.trackArtist
    }))
  };
}
