import { useState, useCallback } from 'react';
import type { UploadJob } from '../contexts/UploadQueueContext';
import { useUploadQueue } from './useUploadQueue';
import { useUploadCancelFlow } from './useUploadCancelFlow';

export type UploadBadgeTone = 'progress' | 'warning' | 'danger';

/** 色名で持たない理由は utils/backgroundTaskLabel の TaskBadgeTone と同じ */
function getBadgeTone(jobs: UploadJob[]): UploadBadgeTone | null {
  if (jobs.some((j) => j.status === 'failed')) return 'danger';
  if (jobs.some((j) => j.status === 'awaiting_resume')) return 'warning';
  if (jobs.some((j) => j.status === 'uploading' || j.status === 'pending' || j.status === 'paused'))
    return 'progress';
  return null;
}

export function useUploadQueueState() {
  const { jobs, retryJob, dismissJob, attachFilesToJob, pauseJob, resumeJob, cancelJob } =
    useUploadQueue();
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);
  const badgeTone = getBadgeTone(jobs);

  const closePopover = useCallback(() => setIsPopoverOpen(false), []);
  const { pendingCancelJob, handleCancel, handleCancelConfirm, handleCancelModalClose } =
    useUploadCancelFlow({ pauseJob, resumeJob, cancelJob, onBeforeConfirm: closePopover });

  return {
    jobs,
    retryJob,
    dismissJob,
    attachFilesToJob,
    pauseJob,
    resumeJob,
    pendingCancelJob,
    isPopoverOpen,
    setIsPopoverOpen,
    badgeTone,
    handleCancel,
    handleCancelConfirm,
    handleCancelModalClose
  };
}
