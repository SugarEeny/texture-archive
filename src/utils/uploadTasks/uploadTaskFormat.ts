import type { UploadJob } from '../../contexts/uploadQueueJobs';
import { formatSize } from '../fileUtils';
import type { BookmarkCarryResult } from '../../../server/helpers/bookmarkCarry/bookmarkCarryTypes';

const pad = (n: number) => String(n).padStart(2, '0');

/** 'YYYY/MM/DD'（端末のローカル日付） */
export function formatDate(d: Date): string {
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
}

/** 'HH:mm' */
export function formatTime(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatDateTime(d: Date): string {
  return `${formatDate(d)} ${formatTime(d)}`;
}

/** 経過時間。1 分未満は「1 分未満」、1 時間以上は「1 時間 5 分」 */
export function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return '1 分未満';
  if (minutes < 60) return `${minutes} 分`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} 時間` : `${h} 時間 ${m} 分`;
}

export interface FileSummary {
  fileCount: number;
  totalBytes: number;
}

/** 「3 ファイル・2.40 GB」。サイズは既存の formatSize に合わせる（GB は小数 2 桁） */
export function formatFileSummary({ fileCount, totalBytes }: FileSummary): string {
  return `${fileCount} ファイル・${formatSize(totalBytes)}`;
}

/** 進行中の 2 行目: 「3 ファイル・2.40 GB・開始 21:14」 */
export function formatActiveMeta(summary: FileSummary, startedAt: Date | string): string {
  return `${formatFileSummary(summary)}・開始 ${formatTime(new Date(startedAt))}`;
}

/**
 * 履歴の 2 行目: 「3 ファイル・2.40 GB・2026/11/21 21:14 → 21:31（17 分）」。
 * 日付をまたいだら終了側にも日付を付ける。終わっていなければ開始だけ。
 */
export function formatHistoryMeta(
  summary: FileSummary,
  startedAt: Date | string,
  finishedAt: Date | string | null
): string {
  const start = new Date(startedAt);
  const head = `${formatFileSummary(summary)}・${formatDateTime(start)}`;
  if (!finishedAt) return head;
  const end = new Date(finishedAt);
  const sameDay = formatDate(start) === formatDate(end);
  const endText = sameDay ? formatTime(end) : formatDateTime(end);
  return `${head} → ${endText}（${formatDuration(end.getTime() - start.getTime())}）`;
}

/** 別の端末の行の注記 */
export function formatRemoteNote(minutesAgo: number, stale: boolean): string {
  const ago = minutesAgo < 1 ? '1 分以内' : `${minutesAgo} 分前`;
  return stale ? `応答なし（${ago}に更新）` : `別の端末で送信中（${ago}に更新）`;
}

/** ローカルのジョブからファイル数と合計サイズを出す（File とリロード後の fileMetas、採録の束の両方） */
export function summarizeJobFiles(job: UploadJob): FileSummary {
  let fileCount = 0;
  let totalBytes = 0;
  for (const s of job.fileSlots) {
    const list = s.files.length > 0 ? s.files : (s.fileMetas ?? []);
    fileCount += list.length;
    totalBytes += list.reduce((sum, f) => sum + f.size, 0);
    if (s.collectedFiles) {
      fileCount += s.collectedFiles.fileCount;
      totalBytes += s.collectedFiles.totalBytes;
    }
  }
  return { fileCount, totalBytes };
}

/** 引き継いだ件数（同じ名前・絵で照合・1 ファイル同士の合計） */
export function carriedCount(r: BookmarkCarryResult): number {
  return r.carried.sameName + r.carried.hash + r.carried.singleFile;
}

/** 「4 件を引き継ぎ、2 件を削除」。どちらも 0 なら null */
export function formatBookmarkResultHeadline(r: BookmarkCarryResult): string | null {
  const parts = [
    carriedCount(r) > 0 ? `${carriedCount(r)} 件を引き継ぎ` : null,
    r.deleted > 0 ? `${r.deleted} 件を削除` : null
  ].filter((t): t is string => t !== null);
  return parts.length > 0 ? parts.join('、') : null;
}

/** 履歴行の 3 行目用「ブックマーク 4 件を引き継ぎ、2 件を削除」。どちらも 0 なら null */
export function formatBookmarkResultNote(r: BookmarkCarryResult): string | null {
  const head = formatBookmarkResultHeadline(r);
  return head && `ブックマーク ${head}`;
}

/** 引き継ぎの内訳「引き継ぎ: 同じ名前 3 ・ 絵で照合 1」（0 は省く）。引き継ぎが無ければ null */
export function formatCarriedBreakdown(r: BookmarkCarryResult): string | null {
  const parts = [
    r.carried.sameName > 0 ? `同じ名前 ${r.carried.sameName}` : null,
    r.carried.hash > 0 ? `絵で照合 ${r.carried.hash}` : null,
    r.carried.singleFile > 0 ? `1 ファイル同士 ${r.carried.singleFile}` : null
  ].filter((t): t is string => t !== null);
  return parts.length > 0 ? `引き継ぎ: ${parts.join(' ・ ')}` : null;
}
