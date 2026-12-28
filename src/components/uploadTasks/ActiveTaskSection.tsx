import { useEffect, useMemo, useState } from 'react';
import { TaskSectionHeading } from './TaskSectionHeading';
import { ActiveTaskRow } from './ActiveTaskRow';
import { AwaitingResumeTaskRow } from './AwaitingResumeTaskRow';
import { RemoteTaskRow } from './RemoteTaskRow';
import { UploadCancelModal } from '../UploadCancelModal';
import { useUploadCancelFlow } from '../../hooks/useUploadCancelFlow';
import type { UploadJob } from '../../contexts/uploadQueueJobs';
import type { FileSlot } from '../../utils/fileUtils';
import type { UploadTaskDto } from '../../../server/helpers/uploadTasks/uploadTaskTypes';
import { mergeActiveTasks } from '../../utils/uploadTasks/mergeActiveTasks';

/** 「n 分前に更新」「応答なし」を古いままにしない描き直しの間隔 */
const NOW_TICK_MS = 30_000;

/** キューの操作（useUploadQueue の一部） */
export interface ActiveTaskQueueOps {
  pauseJob: (id: string) => void;
  resumeJob: (id: string) => void;
  cancelJob: (id: string, opts?: { deleteContent?: boolean }) => Promise<void>;
  retryJob: (id: string) => void;
  dismissJob: (id: string) => void;
  attachFilesToJob: (id: string, fileSlots: FileSlot[]) => void;
}

interface Props {
  /** このブラウザのキューのジョブ */
  jobs: UploadJob[];
  /** サーバーの未終了の記録（useActiveUploadTasks） */
  tasks: UploadTaskDto[];
  /** admin のときだけユーザー名 tag を出す */
  showUser: boolean;
  /** このブラウザのジョブにサーバーの行が無いときに出す名前（ログイン中のユーザー） */
  localUsername?: string | null;
  queue: ActiveTaskQueueOps;
}

/**
 * 「進行中・要対応」。ローカルのジョブ（操作できる）→ 別の端末の行の順。
 * 外枠が `@container`（行のレイアウトは幅で PC / SP を切り替える）。
 * 取り消しの確認（一時停止 → モーダル → 確定で取り消し / 閉じたら再開）はここで持つ。
 */
export function ActiveTaskSection({ jobs, tasks, showUser, localUsername, queue }: Props) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), NOW_TICK_MS);
    return () => clearInterval(timer);
  }, []);

  const { pauseJob, resumeJob, cancelJob } = queue;
  const { pendingCancelJob, handleCancel, handleCancelConfirm, handleCancelModalClose } =
    useUploadCancelFlow({ pauseJob, resumeJob, cancelJob });

  const rows = useMemo(() => mergeActiveTasks(jobs, tasks, now), [jobs, tasks, now]);
  // 行へ渡す操作の束は参照を安定させる（行は memo）
  const actions = useMemo(
    () => ({
      onPause: pauseJob,
      onResume: resumeJob,
      onCancel: handleCancel,
      onRetry: queue.retryJob,
      onDismiss: queue.dismissJob
    }),
    [pauseJob, resumeJob, handleCancel, queue.retryJob, queue.dismissJob]
  );

  return (
    <section className='@container' aria-label='進行中・要対応'>
      <TaskSectionHeading title='進行中・要対応' count={rows.length} />
      {rows.length === 0 ? (
        <p className='rounded-xl border border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground'>
          転送中のファイルはありません
        </p>
      ) : (
        <ul className='overflow-hidden rounded-xl border border-border bg-card'>
          {rows.map((row) => {
            switch (row.kind) {
              case 'local':
                return (
                  <ActiveTaskRow
                    key={row.job.id}
                    job={row.job}
                    task={row.task}
                    showUser={showUser}
                    localUsername={localUsername}
                    actions={actions}
                  />
                );
              case 'awaiting_resume':
                return (
                  <AwaitingResumeTaskRow
                    key={row.job.id}
                    job={row.job}
                    task={row.task}
                    showUser={showUser}
                    localUsername={localUsername}
                    onAttach={queue.attachFilesToJob}
                    onDismiss={queue.dismissJob}
                  />
                );
              case 'remote':
                return (
                  <RemoteTaskRow
                    key={row.task.id}
                    task={row.task}
                    stale={row.stale}
                    minutesAgo={row.minutesAgo}
                    showUser={showUser}
                  />
                );
            }
          })}
        </ul>
      )}
      <UploadCancelModal
        open={pendingCancelJob !== null}
        job={pendingCancelJob}
        onConfirm={handleCancelConfirm}
        onCancel={handleCancelModalClose}
      />
    </section>
  );
}
