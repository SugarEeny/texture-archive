import { useUploadQueue } from './useUploadQueue';
import type { UploadJob, UploadStatus } from '../contexts/UploadQueueContext';
import { buildJobLabel, isDeterminate } from '../utils/uploadJobLabel';

export type ProcessingInfo = {
  status: UploadStatus;
  progress: number;
  label: string;
  determinate?: boolean;
  /**
   * 作品を開かせない（サーバーも読み取りを 409 で止める）。失敗したジョブは開ける。
   * useProcessingStatus は必ず入れる。省略可なのは表示だけを見る部品のテストで手書きする値のため
   */
  blocksAccess?: boolean;
};

/**
 * サーバーの contentBusyGuard と同じ条件。新規は作成から完了まで、
 * 編集は古いファイルが残っている転送中は開け、ファイルを入れ替える finalize の間だけ止める
 */
function blocksAccess(job: Pick<UploadJob, 'mode' | 'status'>): boolean {
  if (job.status === 'failed') return false;
  return job.mode === 'create' || job.status === 'finalizing';
}

export function useProcessingStatus(contentId: number | undefined): ProcessingInfo | null {
  const { jobs } = useUploadQueue();

  if (contentId === undefined) return null;

  const job = jobs.find((j) => j.contentId === contentId);
  if (!job) return null;

  return {
    status: job.status,
    progress: job.progress,
    label: buildJobLabel({
      status: job.status,
      progress: job.progress,
      finalizeProgress: job.finalizeProgress
    }),
    determinate: isDeterminate({
      status: job.status,
      progress: job.progress,
      finalizeProgress: job.finalizeProgress
    }),
    blocksAccess: blocksAccess(job)
  };
}
