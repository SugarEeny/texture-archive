import { useCallback, useEffect, useState } from 'react';
import { api } from '@/services/api';
import { useBackgroundTasks } from '@/contexts/BackgroundTaskContext';
import {
  COMIC_INFO_BULK_WRITE_TASK_ID,
  type ComicInfoBulkStatus,
  type ComicInfoBulkWriteMode
} from '@/types/backgroundTasks';

/** 「まず N 件だけ試す」の既定値 */
export const TRY_FIRST_LIMIT = 10;

/**
 * ComicInfo.xml の一括書き込みの対象件数と、開始・中断操作。
 *
 * 進捗の実体はここでは持たない（ヘッダーのバックグラウンドタスクが持つ）。`done`/`total`/`detail`
 * はタスクからの導出値で、走行中カード（`BulkTaskRunningFooter`）の表示専用。書き込みは
 * 長くかかりうるので、この画面に人を縛り付けない（`useFingerprintBackfill` と同じ設計）。
 */
export function useComicInfoBulkWrite() {
  const { tasks, refresh, cancel: cancelTask } = useBackgroundTasks();
  const [status, setStatus] = useState<ComicInfoBulkStatus | null>(null);
  const [mode, setMode] = useState<ComicInfoBulkWriteMode>('pending');
  const [overwriteForeign, setOverwriteForeign] = useState(false);
  const [tryFirst, setTryFirst] = useState(false);
  const [tryFirstLimit, setTryFirstLimit] = useState(TRY_FIRST_LIMIT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const task = tasks.find((t) => t.id === COMIC_INFO_BULK_WRITE_TASK_ID) ?? null;
  const running = task?.status === 'running';
  // 完了を 1 度だけ拾う合図。ref を置かずに済むよう「値が変わること」を使う
  const finishedAt = task !== null && !running ? task.finishedAt : null;

  const fetchStatus = useCallback(async (): Promise<ComicInfoBulkStatus | null> => {
    try {
      return await api.getComicInfoBulkStatus();
    } catch {
      // 件数が取れなくても画面そのものは使える（開始は 0 件扱いになり弾かれる）
      return null;
    }
  }, []);

  // finishedAt が変わる = 書き込みが終わった。件数を取り直す
  useEffect(() => {
    let alive = true;
    void fetchStatus().then((next) => {
      if (alive) setStatus(next);
    });
    return () => {
      alive = false;
    };
  }, [fetchStatus, finishedAt]);

  const targetCount = status === null ? 0 : mode === 'pending' ? status.pendingTotal : status.total;

  // 1 未満・NaN・非整数は「1 件に丸める」のではなく canStart を false にする
  // （見えている値と違う件数がこっそり送られるのを避ける）
  const tryFirstLimitInvalid = tryFirst && !Number.isInteger(tryFirstLimit);
  const limitTooSmall = tryFirst && tryFirstLimit < 1;

  const start = useCallback((): void => {
    setBusy(true);
    setError(null);
    api
      .startComicInfoBulkWrite({
        mode,
        overwriteForeign,
        ...(tryFirst ? { limit: tryFirstLimit } : {})
      })
      .then(() => refresh())
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : 'ComicInfo の一括書き込みを開始できませんでした')
      )
      .finally(() => setBusy(false));
  }, [mode, overwriteForeign, tryFirst, tryFirstLimit, refresh]);

  // start と busy を共有する: 開始直後の二重中断・中断直後の二重開始を両方防ぐ
  const cancel = useCallback((): void => {
    if (busy) return;
    setBusy(true);
    setError(null);
    cancelTask(COMIC_INFO_BULK_WRITE_TASK_ID)
      .then(() => refresh())
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : 'ComicInfo の一括書き込みを中断できませんでした')
      )
      .finally(() => setBusy(false));
  }, [busy, cancelTask, refresh]);

  return {
    status,
    mode,
    setMode,
    overwriteForeign,
    setOverwriteForeign,
    tryFirst,
    setTryFirst,
    tryFirstLimit,
    setTryFirstLimit,
    targetCount,
    task,
    running,
    done: task?.done ?? 0,
    total: task?.total ?? 0,
    detail: task?.detail ?? null,
    canStart: !busy && !running && targetCount > 0 && !tryFirstLimitInvalid && !limitTooSmall,
    busy,
    error,
    start,
    cancel
  };
}

export type UseComicInfoBulkWrite = ReturnType<typeof useComicInfoBulkWrite>;
