type ContentFile = { fileIndex: number; length: number | null };
type ProgressRecord = { fileIndex: number; position: number; isFinished: boolean };

export function computeProgressPercent(
  files: ContentFile[],
  progressRecords: ProgressRecord[],
  contentTypeId?: string
): number | null {
  if (files.length === 0) return null;

  // image type: viewer は fileIndex=0 に position=pageNumber で保存するため position ベースで計算
  if (contentTypeId === 'image') {
    if (progressRecords.some((p) => p.isFinished)) return 100;
    const rec = progressRecords.find((p) => p.fileIndex === 0);
    if (!rec) return 0;
    return Math.min(100, Math.floor((rec.position / files.length) * 100));
  }

  if (files.some((f) => f.length === null)) return null;
  const totalLength = files.reduce((sum, f) => sum + (f.length as number), 0);
  if (totalLength === 0) return null;

  const progressMap = new Map(progressRecords.map((p) => [p.fileIndex, p]));
  let elapsed = 0;
  for (const file of files) {
    const p = progressMap.get(file.fileIndex);
    if (p?.isFinished) {
      elapsed += file.length as number;
    } else if (p) {
      elapsed += p.position;
    }
  }
  return Math.floor((elapsed / totalLength) * 100);
}

// isFinished を「全体とみなす」処理をせず、実際の position で吹き出し位置 % を返す
export function computePositionPercent(
  files: ContentFile[],
  progressRecords: ProgressRecord[],
  contentTypeId?: string
): number | null {
  if (files.length === 0) return null;

  if (contentTypeId === 'image') {
    const rec = progressRecords.find((p) => p.fileIndex === 0);
    if (!rec) return null;
    return Math.min(100, Math.floor((rec.position / files.length) * 100));
  }

  if (files.some((f) => f.length === null)) return null;
  const totalLength = files.reduce((sum, f) => sum + (f.length as number), 0);
  if (totalLength === 0) return null;

  const progressMap = new Map(progressRecords.map((p) => [p.fileIndex, p]));
  let elapsed = 0;
  for (const file of files) {
    const p = progressMap.get(file.fileIndex);
    if (p) elapsed += p.position; // isFinished でも position をそのまま使う
  }
  return Math.floor((elapsed / totalLength) * 100);
}

/**
 * 全ファイルが視聴完了かどうかを返す。
 */
export function computeIsCompleted(fileCount: number, progressRecords: ProgressRecord[]): boolean {
  if (fileCount === 0) return false;
  const finishedCount = progressRecords.filter((p) => p.isFinished).length;
  return finishedCount >= fileCount;
}
