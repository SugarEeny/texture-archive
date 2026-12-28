import type { UploadJob } from '../../contexts/uploadQueueJobs';
import type { UploadTaskDto } from '../../../server/helpers/uploadTasks/uploadTaskTypes';
import {
  UPLOAD_JOB_STATUS_LABEL,
  UPLOAD_TASK_STATUS_LABEL,
  formatFinalizeStep
} from './uploadTaskStatusLabel';

/** 状態ラベルの色。意味色は destructive / warning の 2 つだけ（docs/design_system.md §1.4） */
export type ProgressTone = 'primary' | 'muted' | 'destructive' | 'warning';

export interface ProgressView {
  label: string;
  tone: ProgressTone;
  /** 0〜100。null = 割合が出せない（バーは出さない / 不定表示） */
  progress: number | null;
  /** 仕上げ中の工程（「ハッシュを計算中 120/340」） */
  stepText: string | null;
}

/** このブラウザのキューのジョブの進捗表示 */
export function jobProgressView(job: UploadJob): ProgressView {
  const label = UPLOAD_JOB_STATUS_LABEL[job.status];
  switch (job.status) {
    case 'uploading':
      return { label, tone: 'primary', progress: job.progress, stepText: null };
    case 'paused':
      return { label, tone: 'muted', progress: job.progress, stepText: null };
    case 'finalizing':
      return {
        label,
        tone: 'primary',
        progress: job.finalizeProgress ? job.progress : null,
        stepText: job.finalizeProgress ? formatFinalizeStep(job.finalizeProgress) : null
      };
    case 'failed':
      return { label, tone: 'destructive', progress: null, stepText: null };
    case 'awaiting_resume':
      return { label, tone: 'warning', progress: null, stepText: null };
    case 'pending':
      return { label, tone: 'muted', progress: null, stepText: null };
  }
}

/** 別の端末で動いているタスクの進捗表示（DTO の progress をそのまま使う） */
export function remoteProgressView(task: UploadTaskDto, stale: boolean): ProgressView {
  if (stale) return { label: '応答なし', tone: 'warning', progress: task.progress, stepText: null };
  const label = UPLOAD_TASK_STATUS_LABEL[task.status];
  switch (task.status) {
    case 'uploading':
      return { label, tone: 'primary', progress: task.progress, stepText: null };
    case 'paused':
      return { label, tone: 'muted', progress: task.progress, stepText: null };
    case 'finalizing':
      return { label, tone: 'primary', progress: null, stepText: null };
    case 'failed':
      return { label, tone: 'destructive', progress: null, stepText: null };
    default:
      return { label, tone: 'muted', progress: null, stepText: null };
  }
}
