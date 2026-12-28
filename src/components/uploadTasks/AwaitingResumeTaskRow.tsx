import { memo, useMemo, useRef, useState } from 'react';
import { Button } from '../ui/button';
import { TaskRowHeader } from './TaskRowHeader';
import { TaskRowLayout } from './TaskRowLayout';
import { TaskSlotBreakdown } from './TaskSlotBreakdown';
import type { UploadJob } from '../../contexts/uploadQueueJobs';
import { buildUploadTaskSlots } from '../../contexts/uploadTaskPayload';
import { useResumeFilePicker } from '../../hooks/useResumeFilePicker';
import type { FileSlot } from '../../utils/fileUtils';
import type { UploadTaskDto } from '../../../server/helpers/uploadTasks/uploadTaskTypes';
import { formatFileSummary, summarizeJobFiles } from '../../utils/uploadTasks/uploadTaskFormat';

interface Props {
  job: UploadJob;
  task: UploadTaskDto | null;
  showUser: boolean;
  /** サーバーの行が無いときに出す名前（このブラウザのジョブは自分のもの） */
  localUsername?: string | null;
  onAttach: (jobId: string, fileSlots: FileSlot[]) => void;
  onDismiss: (jobId: string) => void;
}

/**
 * ページを再読み込みして File を失ったジョブ（再選択待ち）。warning の枠で囲む。
 * 手元のファイルが 1 つも無く作品ファイル（束）だけのジョブは、選び直すものが無いので
 * 「再開」でそのまま続ける（ポップオーバーの AwaitingResumeRow と同じ扱い）。
 */
export const AwaitingResumeTaskRow = memo(function AwaitingResumeTaskRow({
  job,
  task,
  showUser,
  localUsername,
  onAttach,
  onDismiss
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const attach = (slots: FileSlot[]) => onAttach(job.id, slots);
  const { mismatchError, allExpectedMetas, handleFiles } = useResumeFilePicker(job, attach);
  const slots = useMemo(() => buildUploadTaskSlots(job), [job]);
  const summary = summarizeJobFiles(job);
  const resumeWithoutFiles =
    allExpectedMetas.length === 0 && job.fileSlots.some((s) => s.collectedFiles);

  return (
    <TaskRowLayout
      warn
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
          meta={`ファイルの再選択待ち（ページを再読み込みしたため）・${formatFileSummary(summary)}`}
          metaTone='warning'
          note={mismatchError}
          noteTone='destructive'
        />
      }
      actions={
        <>
          <input
            ref={inputRef}
            type='file'
            multiple
            className='hidden'
            data-testid={`resume-file-input-${job.id}`}
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              if (files.length > 0) handleFiles(files);
            }}
          />
          {resumeWithoutFiles ? (
            <Button variant='outline' size='sm' onClick={() => attach(job.fileSlots)}>
              再開
            </Button>
          ) : (
            <Button variant='outline' size='sm' onClick={() => inputRef.current?.click()}>
              ファイルを再選択
            </Button>
          )}
          <Button variant='outline' size='sm' onClick={() => onDismiss(job.id)}>
            破棄
          </Button>
        </>
      }
      breakdown={<TaskSlotBreakdown slots={slots} />}
    />
  );
});
