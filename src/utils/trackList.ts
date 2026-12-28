export type TrackFile = {
  fileIndex: number;
  fileName: string | null;
  /** 採録から取り込んだ元の名前。表示にだけ使う（鍵は fileName） */
  originalName?: string | null;
  length: number | null;
  position?: number | null;
  isFinished?: boolean;
  /** 音声の埋め込みタグ。表示は utils/audioTrackLabel 経由 */
  trackTitle?: string | null;
  trackArtist?: string | null;
};

/** ファイルの再生進捗を 0–100% で返す。完了は 100、未再生は 0。 */
export function fileProgressPct(file: TrackFile): number {
  if (file.isFinished) return 100;
  if (file.length == null || file.length === 0 || file.position == null) return 0;
  return Math.min(100, Math.max(0, (file.position / file.length) * 100));
}

/** バー上の fraction 位置（0–1）から ms を返す（バークリック用）。 */
export function rowSeekMs(length: number, fraction: number): number {
  return Math.round(length * fraction);
}

/** 行クリック時の再生開始 ms を返す。完了済みは0（見直し）、途中は保存位置、未再生は0。 */
export function rowResumeMs(file: TrackFile): number {
  if (file.isFinished) return 0;
  return file.position ?? 0;
}
