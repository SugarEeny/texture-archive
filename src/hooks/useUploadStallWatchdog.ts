import { useEffect, type MutableRefObject } from 'react';
import type Uppy from '@uppy/core';
import { logger } from '../utils/logger';
import { isUploadStalled, MAX_STALL_KICKS, type UploadJob } from '../contexts/uploadQueueJobs';

// stall watchdog のポーリング間隔・resume までの猶予
const STALL_CHECK_INTERVAL_MS = 2000;
const STALL_KICK_RESUME_DELAY_MS = 300;

interface Refs {
  currentJobIdRef: MutableRefObject<string | null>;
  uppyRef: MutableRefObject<Uppy | null>;
  jobsRef: MutableRefObject<UploadJob[]>;
  lastProgressAtRef: MutableRefObject<number>;
  stallKickCountRef: MutableRefObject<number>;
}

/**
 * stall watchdog: LAN 越しの転送がサイレントにハングした際、手動 pause/resume 相当の
 * 強制再接続を自動で行う（tus のリトライはエラー発火時のみ動作し、ハングでは発動しないため）
 */
export function useUploadStallWatchdog(refs: Refs): void {
  const { currentJobIdRef, uppyRef, jobsRef, lastProgressAtRef, stallKickCountRef } = refs;

  useEffect(() => {
    const interval = setInterval(() => {
      const jobId = currentJobIdRef.current;
      const uppy = uppyRef.current;
      if (!jobId || !uppy) return;

      const job = jobsRef.current.find((j) => j.id === jobId);
      if (!job || job.status !== 'uploading') return;

      if (!isUploadStalled(lastProgressAtRef.current, Date.now())) return;
      if (stallKickCountRef.current >= MAX_STALL_KICKS) return;

      stallKickCountRef.current += 1;
      logger.info('upload', 'Stall detected, auto pause/resume', {
        jobId,
        kickCount: stallKickCountRef.current
      });
      uppy.pauseAll();
      setTimeout(() => {
        if (currentJobIdRef.current === jobId) uppy.resumeAll();
      }, STALL_KICK_RESUME_DELAY_MS);
    }, STALL_CHECK_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [currentJobIdRef, uppyRef, jobsRef, lastProgressAtRef, stallKickCountRef]);
}
