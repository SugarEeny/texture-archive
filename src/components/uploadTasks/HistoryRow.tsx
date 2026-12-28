import { memo, useState } from 'react';
import { Ban, Check, CircleX } from 'lucide-react';
import { TaskRowHeader } from './TaskRowHeader';
import { TaskRowLayout } from './TaskRowLayout';
import { TaskSlotBreakdown } from './TaskSlotBreakdown';
import { cn } from '../../lib/utils';
import type { UploadTaskDto } from '../../../server/helpers/uploadTasks/uploadTaskTypes';
import type { BookmarkCarryResult } from '../../../server/helpers/bookmarkCarry/bookmarkCarryTypes';
import type { BookmarkListKind } from '../bookmarkList/bookmarkListEntry';
import { TaskBookmarkResult } from './TaskBookmarkResult';
import {
  formatBookmarkResultNote,
  formatHistoryMeta
} from '../../utils/uploadTasks/uploadTaskFormat';
import { UPLOAD_TASK_STATUS_LABEL } from '../../utils/uploadTasks/uploadTaskStatusLabel';

interface Props {
  task: UploadTaskDto;
  showUser: boolean;
  /** 上げ直しで動いたブックマークの結果（DTO からの取り出しは呼び出し側） */
  bookmarkResult?: BookmarkCarryResult | null;
  /** 作品形式の種類（結果の位置の表示に使う） */
  bookmarkKind?: BookmarkListKind | null;
}

/** 結果（✓ 完了 = success / 失敗 = destructive / 取り消し = muted）。終了状態以外は来ない前提で muted に倒す */
function ResultCell({ status }: { status: UploadTaskDto['status'] }) {
  const label = UPLOAD_TASK_STATUS_LABEL[status];
  const tone =
    status === 'completed'
      ? 'text-success'
      : status === 'failed'
        ? 'text-destructive'
        : 'text-muted-foreground';
  const Icon = status === 'completed' ? Check : status === 'failed' ? CircleX : Ban;
  return (
    <span
      data-testid='history-result'
      className={cn('flex w-20 items-center gap-1.5 text-xs font-medium', tone)}
    >
      <Icon className='size-4 shrink-0' aria-hidden />
      {label}
    </span>
  );
}

/** 履歴の 1 行。展開すると失敗文言（あれば）とファイルの内訳 */
export const HistoryRow = memo(function HistoryRow({
  task,
  showUser,
  bookmarkResult = null,
  bookmarkKind = null
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const failed = task.status === 'failed';
  const note = bookmarkResult ? formatBookmarkResultNote(bookmarkResult) : null;
  return (
    <TaskRowLayout
      expanded={expanded}
      onToggle={() => setExpanded((v) => !v)}
      header={
        <TaskRowHeader
          thumbnailUrl={task.thumbnailUrl}
          contentTypeId={task.contentTypeId}
          title={task.title}
          contentId={task.contentId}
          mode={task.mode}
          username={showUser ? task.username : null}
          meta={formatHistoryMeta(task, task.startedAt, task.finishedAt)}
          note={note}
          noteTone={bookmarkResult && bookmarkResult.deleted > 0 ? 'warning' : 'muted'}
        />
      }
      progress={<ResultCell status={task.status} />}
      breakdown={
        <>
          {task.errorMessage && (
            <p
              className={cn(
                'mr-4 mb-2 ml-[calc(1rem+3.75rem)] text-xs @max-2xl:ml-4',
                failed ? 'text-destructive' : 'text-muted-foreground'
              )}
            >
              {task.errorMessage}
            </p>
          )}
          <TaskSlotBreakdown slots={task.slots} />
          {bookmarkResult && <TaskBookmarkResult result={bookmarkResult} kind={bookmarkKind} />}
        </>
      }
    />
  );
});
