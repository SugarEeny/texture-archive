import type { UploadJob } from '../../contexts/uploadQueueJobs';
import {
  isTerminalUploadTaskStatus,
  type UploadTaskDto
} from '../../../server/helpers/uploadTasks/uploadTaskTypes';

/** heartbeat がこれ以上途絶えたら「応答なし」 */
export const UPLOAD_TASK_STALE_MS = 2 * 60 * 1000;

export type ActiveTaskRow =
  /** このブラウザのキューにあるジョブ（操作できる）。task はサーバーの行（あれば。サムネ・ユーザー名用） */
  | { kind: 'local'; job: UploadJob; task: UploadTaskDto | null }
  /** リロード後にファイルの再選択待ち（これも操作できる） */
  | { kind: 'awaiting_resume'; job: UploadJob; task: UploadTaskDto | null }
  /** 別の端末（別タブ・別ブラウザ）で送信中。操作はできない */
  | { kind: 'remote'; task: UploadTaskDto; stale: boolean; minutesAgo: number };

/**
 * ローカルのキューのジョブとサーバーの未終了行を 1 本の一覧にする。
 * 同じ id がローカルにあればローカルが正（操作できる）。ローカルに無くサーバーで未終了なら別の端末の行。
 * 並びは、ローカルのジョブ（キュー順）→ リモート（開始が新しい順）。
 */
export function mergeActiveTasks(
  jobs: UploadJob[],
  tasks: UploadTaskDto[],
  now: number
): ActiveTaskRow[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const localIds = new Set(jobs.map((j) => j.id));

  const local: ActiveTaskRow[] = jobs.map((job) => ({
    kind: job.status === 'awaiting_resume' ? 'awaiting_resume' : 'local',
    job,
    task: byId.get(job.id) ?? null
  }));

  const remote: ActiveTaskRow[] = tasks
    .filter((t) => !localIds.has(t.id) && !isTerminalUploadTaskStatus(t.status))
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
    .map((task) => {
      const age = Math.max(0, now - Date.parse(task.heartbeatAt));
      return {
        kind: 'remote' as const,
        task,
        stale: age >= UPLOAD_TASK_STALE_MS,
        minutesAgo: Math.floor(age / 60000)
      };
    });

  return [...local, ...remote];
}
