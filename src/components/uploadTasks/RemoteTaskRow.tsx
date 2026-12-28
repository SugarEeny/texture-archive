import { memo, useState } from 'react';
import { TaskRowHeader } from './TaskRowHeader';
import { TaskRowLayout } from './TaskRowLayout';
import { TaskProgressCell } from './TaskProgressCell';
import { TaskSlotBreakdown } from './TaskSlotBreakdown';
import type { UploadTaskDto } from '../../../server/helpers/uploadTasks/uploadTaskTypes';
import { remoteProgressView } from '../../utils/uploadTasks/taskProgressView';
import { formatActiveMeta, formatRemoteNote } from '../../utils/uploadTasks/uploadTaskFormat';

interface Props {
  task: UploadTaskDto;
  stale: boolean;
  minutesAgo: number;
  showUser: boolean;
}

/** 別の端末で送信中の行。ここからは操作できない（ファイルを持っているのは向こうのブラウザ） */
export const RemoteTaskRow = memo(function RemoteTaskRow({
  task,
  stale,
  minutesAgo,
  showUser
}: Props) {
  const [expanded, setExpanded] = useState(false);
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
          meta={formatActiveMeta(task, task.startedAt)}
          note={formatRemoteNote(minutesAgo, stale)}
          noteTone={stale ? 'warning' : 'muted'}
        />
      }
      progress={<TaskProgressCell view={remoteProgressView(task, stale)} />}
      breakdown={<TaskSlotBreakdown slots={task.slots} />}
    />
  );
});
