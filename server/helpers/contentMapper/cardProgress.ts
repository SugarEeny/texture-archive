import {
  computeProgressPercent,
  computeIsCompleted,
  computePositionPercent
} from '../progressUtils';

export interface CardProgressFile {
  fileIndex: number;
  fileName: string | null;
  length: number | null;
  // 音声の埋め込みタグ。カードのトラックリスト表示と再生キューへの追加に使う
  // （アルバム名・ディスク番号はカードでは使わないので payload に載せない）
  trackTitle?: string | null;
  trackArtist?: string | null;
  /** 取り込み元の元のファイル名（表示用） */
  originalName?: string | null;
}

export interface CardProgressRecord {
  fileIndex: number;
  position: number;
  isFinished: boolean;
}

export interface CardProgressResult {
  progressPercent: number | null;
  positionPercent: number | null;
  isCompleted: boolean;
  lastReadPosition: number | null;
  lastReadFileIndex: number | null;
  currentFileLength: number | null;
  fileCount: number;
  files: Array<{
    fileIndex: number;
    fileName: string | null;
    length: number | null;
    position: number | null;
    isFinished: boolean;
    trackTitle: string | null;
    trackArtist: string | null;
    originalName: string | null;
  }>;
}

/**
 * 一覧カード表示用の進捗導出。formatContentItem の本体と、バリアントメンバー（カード用）双方で共用する。
 */
export function computeCardProgress(
  contentFiles: CardProgressFile[],
  contentProgress: CardProgressRecord[],
  contentTypeId: string | null | undefined
): CardProgressResult {
  // single-pass: 最大 fileIndex の算出と fileIndex → レコードの索引化を 1 ループで行う
  // （重複 fileIndex は従来の .find と同じく先勝ち）
  let lastReadFileIndex: number | null = null;
  const progressByFileIndex = new Map<number, CardProgressRecord>();
  for (const pr of contentProgress) {
    if (lastReadFileIndex == null || pr.fileIndex > lastReadFileIndex) {
      lastReadFileIndex = pr.fileIndex;
    }
    if (!progressByFileIndex.has(pr.fileIndex)) {
      progressByFileIndex.set(pr.fileIndex, pr);
    }
  }
  const lastReadRecord =
    lastReadFileIndex != null ? (progressByFileIndex.get(lastReadFileIndex) ?? null) : null;
  const lastReadPosition = lastReadRecord ? lastReadRecord.position : null;
  const currentFileLength =
    lastReadFileIndex != null
      ? (contentFiles.find((f) => f.fileIndex === lastReadFileIndex)?.length ?? null)
      : contentFiles.length === 1
        ? (contentFiles[0]?.length ?? null)
        : null;
  // 動画は複数ファイル時のみ、音声（audio/voice）は単一トラックでもキュー追加用に
  // ファイル一覧を提供（それ以外は空で payload を節約）
  const supplyFiles =
    (contentTypeId === 'video' && contentFiles.length > 1) ||
    contentTypeId === 'audio' ||
    contentTypeId === 'voice';
  const files = supplyFiles
    ? contentFiles.map((f) => {
        const pr = progressByFileIndex.get(f.fileIndex);
        return {
          fileIndex: f.fileIndex,
          fileName: f.fileName,
          length: f.length,
          position: pr ? pr.position : null,
          isFinished: pr ? pr.isFinished : false,
          trackTitle: f.trackTitle ?? null,
          trackArtist: f.trackArtist ?? null,
          originalName: f.originalName ?? null
        };
      })
    : [];

  return {
    progressPercent: computeProgressPercent(
      contentFiles,
      contentProgress,
      contentTypeId ?? undefined
    ),
    positionPercent: computePositionPercent(
      contentFiles,
      contentProgress,
      contentTypeId ?? undefined
    ),
    isCompleted: computeIsCompleted(contentFiles.length, contentProgress),
    lastReadPosition,
    lastReadFileIndex,
    currentFileLength,
    fileCount: contentFiles.length,
    files
  };
}
