import { useCallback, useEffect, useEffectEvent, useRef } from 'react';
import { useBackgroundTasks } from '../../contexts/BackgroundTaskContext';
import { FOLDER_IMPORT_TASK_ID, FOLDER_IMPORT_TASK_LABELS } from '../../types/folderImport';
import type { TaskSnapshot } from '../../types/backgroundTasks';

export type FolderImportTaskKind = keyof typeof FOLDER_IMPORT_TASK_LABELS;

export interface FolderImportTaskState {
  task: TaskSnapshot | null;
  /** いま走っているもの。無ければ null */
  running: FolderImportTaskKind | null;
  /** 開始の API を呼び、進捗の取得を始める */
  start: (request: () => Promise<TaskSnapshot>) => Promise<void>;
  cancel: () => Promise<void>;
}

const kindOf = (task: TaskSnapshot): FolderImportTaskKind | null =>
  (Object.keys(FOLDER_IMPORT_TASK_LABELS) as FolderImportTaskKind[]).find(
    (kind) => FOLDER_IMPORT_TASK_LABELS[kind] === task.label
  ) ?? null;

/**
 * 責務: 走査・照合・取り込み・元ファイルの削除の進捗を読み、終わったときに知らせる
 * 利用元: InboxFoldersPage・InboxFolderCleanupPage
 * 依存: BackgroundTaskContext（ポーリングはそちらが行う）
 * 注意: 同じ種類キーを 4 つの処理で使い回すので、どれが走っているかは表示名で見分ける。
 *       onFinished は、この画面を開いている間に終わったときだけ呼ぶ。
 */
export function useFolderImportTask(
  onFinished: (kind: FolderImportTaskKind, task: TaskSnapshot | null) => void
): FolderImportTaskState {
  const { tasks, refresh, cancel: cancelTask } = useBackgroundTasks();
  const task = tasks.find((t) => t.id === FOLDER_IMPORT_TASK_ID) ?? null;
  const running = task?.status === 'running' ? kindOf(task) : null;
  /** 走っているのを見た処理の開始時刻。間に別の処理が始まっていても取り違えない */
  const seen = useRef<{ startedAt: string; kind: FolderImportTaskKind } | null>(null);
  const notify = useEffectEvent(onFinished);
  const startedAt = task?.startedAt ?? null;

  useEffect(() => {
    const previous = seen.current;
    const isSame = previous !== null && running !== null && previous.startedAt === startedAt;
    if (isSame) return;
    seen.current = running !== null && startedAt !== null ? { startedAt, kind: running } : null;
    // 間に別の処理が始まっていたら、いまの snapshot は終わった処理のものではない
    if (previous !== null) notify(previous.kind, previous.startedAt === startedAt ? task : null);
  }, [running, startedAt, task]);

  const start = useCallback(
    async (request: () => Promise<TaskSnapshot>) => {
      await request();
      refresh();
    },
    [refresh]
  );
  const cancel = useCallback(() => cancelTask(FOLDER_IMPORT_TASK_ID), [cancelTask]);
  return { task, running, start, cancel };
}
