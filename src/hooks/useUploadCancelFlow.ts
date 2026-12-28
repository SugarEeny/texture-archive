import { useState, useCallback } from 'react';
import type { UploadJob } from '../contexts/UploadQueueContext';

interface Deps {
  pauseJob: (id: string) => void;
  resumeJob: (id: string) => void;
  cancelJob: (id: string, opts?: { deleteContent?: boolean }) => Promise<void>;
  /** 確認モーダルを開く直前の後始末（ポップオーバーを閉じる等） */
  onBeforeConfirm?: () => void;
}

/**
 * 取り消しの流れ: 一時停止 → 確認モーダル → 確定で取り消し / 閉じたら再開。
 */
export function useUploadCancelFlow({ pauseJob, resumeJob, cancelJob, onBeforeConfirm }: Deps) {
  const [pendingCancelJob, setPendingCancelJob] = useState<UploadJob | null>(null);

  const handleCancel = useCallback(
    (job: UploadJob) => {
      pauseJob(job.id);
      setPendingCancelJob(job);
      onBeforeConfirm?.();
    },
    [pauseJob, onBeforeConfirm]
  );

  const handleCancelConfirm = useCallback(
    async (deleteContent: boolean) => {
      if (!pendingCancelJob) return;
      await cancelJob(pendingCancelJob.id, { deleteContent });
      setPendingCancelJob(null);
    },
    [pendingCancelJob, cancelJob]
  );

  const handleCancelModalClose = useCallback(() => {
    if (!pendingCancelJob) return;
    resumeJob(pendingCancelJob.id);
    setPendingCancelJob(null);
  }, [pendingCancelJob, resumeJob]);

  return { pendingCancelJob, handleCancel, handleCancelConfirm, handleCancelModalClose };
}
