import { useCallback, useEffect, useState } from 'react';
import { api } from '@/services/api';
import { useBackgroundTasks } from '@/contexts/BackgroundTaskContext';
import { DIFF_GROUP_SCAN_TASK_ID, type DiffGroupScanStatus } from '@/types/backgroundTasks';

/**
 * 差分グループの一括走査の対象件数と、開始・中断操作。
 *
 * 進捗の実体はここでは持たない（ヘッダーのバックグラウンドタスクが持つ）。`done`/`total`/`detail`
 * はタスクからの導出値で、走行中カード（`BulkTaskRunningFooter`）の表示専用
 * （`useComicInfoBulkWrite` と同じ設計）。
 */
export function useDiffGroupScan() {
  const { tasks, refresh, cancel: cancelTask } = useBackgroundTasks();
  const [status, setStatus] = useState<DiffGroupScanStatus | null>(null);
  const [includeEdited, setIncludeEdited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 200 で task: null（対象 0 件）のときだけ立つ。error とは違う「失敗していない」お知らせ
  const [message, setMessage] = useState<string | null>(null);

  const task = tasks.find((t) => t.id === DIFF_GROUP_SCAN_TASK_ID) ?? null;
  const running = task?.status === 'running';
  // 完了を 1 度だけ拾う合図。ref を置かずに済むよう「値が変わること」を使う
  const finishedAt = task !== null && !running ? task.finishedAt : null;

  const fetchStatus = useCallback(async (): Promise<DiffGroupScanStatus | null> => {
    try {
      return await api.getDiffGroupScanStatus();
    } catch {
      // 件数が取れなくても画面そのものは使える（開始は 0 件扱いになり弾かれる）
      return null;
    }
  }, []);

  // finishedAt が変わる = 走査が終わった。件数を取り直す
  useEffect(() => {
    let alive = true;
    void fetchStatus().then((next) => {
      if (alive) setStatus(next);
    });
    return () => {
      alive = false;
    };
  }, [fetchStatus, finishedAt]);

  // includeEdited が OFF なら手直し済みは対象に入らない（selectDiffGroupScanTargets と同じ絞り）
  const targetCount = status === null ? 0 : includeEdited ? status.total : status.pending;

  const start = useCallback((): void => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    api
      .startDiffGroupScan({ includeEdited })
      .then((result) => {
        if (result.task === null) {
          setMessage('対象がありません');
          return;
        }
        refresh();
      })
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : '差分グループのスキャンを開始できませんでした')
      )
      .finally(() => setBusy(false));
  }, [busy, includeEdited, refresh]);

  // start と busy を共有する: 開始直後の二重中断・中断直後の二重開始を両方防ぐ
  const cancel = useCallback((): void => {
    if (busy) return;
    setBusy(true);
    setError(null);
    cancelTask(DIFF_GROUP_SCAN_TASK_ID)
      .then(() => refresh())
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : '差分グループのスキャンを中断できませんでした')
      )
      .finally(() => setBusy(false));
  }, [busy, cancelTask, refresh]);

  return {
    status,
    includeEdited,
    setIncludeEdited,
    targetCount,
    task,
    running,
    done: task?.done ?? 0,
    total: task?.total ?? 0,
    detail: task?.detail ?? null,
    canStart: !busy && !running && targetCount > 0,
    busy,
    error,
    message,
    start,
    cancel
  };
}

export type UseDiffGroupScan = ReturnType<typeof useDiffGroupScan>;
