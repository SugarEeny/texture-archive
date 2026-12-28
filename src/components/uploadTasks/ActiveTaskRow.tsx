import { memo, useMemo, useState } from 'react';
import { Button } from '../ui/button';
import { TaskRowHeader } from './TaskRowHeader';
import { TaskRowLayout } from './TaskRowLayout';
import { TaskProgressCell } from './TaskProgressCell';
import { TaskSlotBreakdown } from './TaskSlotBreakdown';
import type { UploadJob } from '../../contexts/uploadQueueJobs';
import { buildUploadTaskSlots } from '../../contexts/uploadTaskPayload';
import type { UploadTaskDto } from '../../../server/helpers/uploadTasks/uploadTaskTypes';
import { jobProgressView } from '../../utils/uploadTasks/taskProgressView';
import { formatActiveMeta, summarizeJobFiles } from '../../utils/uploadTasks/uploadTaskFormat';

export interface ActiveTaskActions {
  onPause: (jobId: string) => void;
  onResume: (jobId: string) => void;
  /** 確認モーダルを開く（一時停止してから）。実際の取り消しは呼び出し側 */
  onCancel: (job: UploadJob) => void;
  onRetry: (jobId: string) => void;
  onDismiss: (jobId: string) => void;
}

interface Props {
  job: UploadJob;
  /** サーバーの記録（サムネ・ユーザー名用。まだ届いていなければ null） */
  task: UploadTaskDto | null;
  /** admin のときだけユーザー名 tag を出す */
  showUser: boolean;
  /** サーバーの行が無いとき（失敗で終了済み等）に出す名前（このブラウザのジョブは自分のもの） */
  localUsername?: string | null;
  actions: ActiveTaskActions;
}

function renderRowButtons(job: UploadJob, actions: ActiveTaskActions) {
  const cancel = (
    <Button
      variant='outline'
      size='sm'
      className='text-destructive'
      onClick={() => actions.onCancel(job)}
    >
      取り消し
    </Button>
  );
  switch (job.status) {
    case 'uploading':
      return (
        <>
          <Button variant='outline' size='sm' onClick={() => actions.onPause(job.id)}>
            一時停止
          </Button>
          {cancel}
        </>
      );
    case 'paused':
      return (
        <>
          <Button variant='outline' size='sm' onClick={() => actions.onResume(job.id)}>
            再開
          </Button>
          {cancel}
        </>
      );
    case 'pending':
      return cancel;
    case 'failed':
      return (
        <>
          <Button variant='outline' size='sm' onClick={() => actions.onRetry(job.id)}>
            再試行
          </Button>
          <Button variant='outline' size='sm' onClick={() => actions.onDismiss(job.id)}>
            破棄
          </Button>
        </>
      );
    default:
      // 仕上げ中（サーバーが処理中で止められない）
      return null;
  }
}

/** このブラウザのキューにあるジョブの行（操作できる） */
export const ActiveTaskRow = memo(function ActiveTaskRow({
  job,
  task,
  showUser,
  localUsername,
  actions
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const view = jobProgressView(job);
  const slots = useMemo(() => buildUploadTaskSlots(job), [job]);
  const failed = job.status === 'failed';
  const buttons = renderRowButtons(job, actions);

  return (
    <TaskRowLayout
      expanded={expanded}
      onToggle={() => setExpanded((v) => !v)}
      header={
        <TaskRowHeader
          thumbnailUrl={task?.thumbnailUrl ?? null}
          contentTypeId={job.contentTypeId}
          title={job.contentTitle}
          contentId={job.contentId}
          mode={job.mode}
          username={showUser ? (task?.username ?? localUsername) : null}
          meta={formatActiveMeta(summarizeJobFiles(job), job.createdAt)}
          note={failed ? job.error : null}
          noteTone='destructive'
        />
      }
      progress={<TaskProgressCell view={view} />}
      actions={buttons}
      breakdown={<TaskSlotBreakdown slots={slots} />}
    />
  );
});
