import { useCallback, useEffect, useState } from 'react';
import { api } from '@/services/api';
import { useBackgroundTasks } from '@/contexts/BackgroundTaskContext';
import { FINGERPRINT_BACKFILL_TASK_ID, type FingerprintStatus } from '@/types/backgroundTasks';
import type { FingerprintBackfillKind } from '@/services/api/duplicatesApi';

/**
 * 指紋の未計算件数と、走査の開始・中断。
 *
 * 進捗の実体はここでは持たない。ヘッダーのバックグラウンドタスクが持ち、
 * ここは表示用の導出値だけ（`done`/`total`/`detail`。`useDiffGroupScan` と同じ設計）。
 * 走査は数十分かかるので、この画面に人を縛り付けない。
 */

export interface FingerprintKindRow {
  key: FingerprintBackfillKind;
  label: string;
  count: number;
  note?: string;
  /** fpcalc が無い等で計算できない。理由つきで出す */
  blockedReason?: string;
}

/** 設定画面の指紋トグルと同じ言い回しに揃える */
const KIND_DEFS: { key: FingerprintBackfillKind; label: string; note?: string }[] = [
  { key: 'image', label: '画像・漫画・CG集・PDF' },
  { key: 'video', label: '動画', note: '1 本あたり数秒' },
  { key: 'audio', label: '音声' }
];

export function useFingerprintBackfill(onCompleted?: () => void) {
  const { tasks, refresh, cancel: cancelTask } = useBackgroundTasks();
  const [status, setStatus] = useState<FingerprintStatus | null>(null);
  // 選択ではなく**除外**を持つ。既定が全部選択なので、件数の到着を待って
  // 初期値を入れ直す必要がない（effect で state を同期しないで済む）
  const [excluded, setExcluded] = useState<Set<FingerprintBackfillKind>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const task = tasks.find((t) => t.id === FINGERPRINT_BACKFILL_TASK_ID) ?? null;
  const running = task?.status === 'running';
  // 完了を 1 度だけ拾う合図。ref を置かずに済むよう「値が変わること」を使う
  const finishedAt = task !== null && !running ? task.finishedAt : null;

  const fetchStatus = useCallback(async (): Promise<FingerprintStatus | null> => {
    try {
      return await api.getFingerprintStatus();
    } catch {
      // 件数が取れなくても重複整理そのものは使える。黙って畳む
      return null;
    }
  }, []);

  // finishedAt が変わる = 走査が終わった。件数を取り直し、候補も取り直してもらう。
  // 完了済みのタスクが残っている状態でこの画面を開くと 1 度余計に再スキャンが
  // 走るが、まさに「新しく計算された作品を見に来た」場面なので害はない。
  // 中断（cancel）でも finishedAt は変わるので同じく onCompleted が 1 回走るが、
  // 再スキャン自体に害は無い（差分グループの走査も同じ挙動）
  useEffect(() => {
    let alive = true;
    void fetchStatus().then((next) => {
      if (alive) setStatus(next);
    });
    if (finishedAt !== null) onCompleted?.();
    return () => {
      alive = false;
    };
  }, [fetchStatus, finishedAt, onCompleted]);

  const audioBlocked = status !== null && !status.fpcalcAvailable;

  const rows: FingerprintKindRow[] = KIND_DEFS.filter((d) => (status?.pending[d.key] ?? 0) > 0).map(
    (d) => ({
      key: d.key,
      label: d.label,
      count: status?.pending[d.key] ?? 0,
      note: d.note,
      // 黙って 0 件のままにすると「押しても減らない」ようにしか見えない
      blockedReason:
        d.key === 'audio' && audioBlocked ? 'fpcalc が見つからないため計算不可' : undefined
    })
  );

  const selected = rows
    .filter((r) => !excluded.has(r.key) && r.blockedReason === undefined)
    .map((r) => r.key);

  const toggle = useCallback(
    (key: FingerprintBackfillKind) =>
      setExcluded((prev) => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      }),
    []
  );

  const start = useCallback((): void => {
    setBusy(true);
    setError(null);
    api
      .startFingerprintBackfill(selected)
      .then(() => refresh())
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : 'ハッシュ計算を開始できませんでした')
      )
      .finally(() => setBusy(false));
  }, [selected, refresh]);

  // start と busy を共有する: 開始直後の二重中断・中断直後の二重開始を両方防ぐ
  const cancel = useCallback((): void => {
    if (busy) return;
    setBusy(true);
    setError(null);
    cancelTask(FINGERPRINT_BACKFILL_TASK_ID)
      .then(() => refresh())
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : 'ハッシュ計算を中断できませんでした')
      )
      .finally(() => setBusy(false));
  }, [busy, cancelTask, refresh]);

  return {
    pendingTotal: status?.pendingTotal ?? 0,
    rows,
    isSelected: useCallback((key: FingerprintBackfillKind) => !excluded.has(key), [excluded]),
    canStart: !busy && !running && selected.length > 0,
    running,
    done: task?.done ?? 0,
    total: task?.total ?? 0,
    detail: task?.detail ?? null,
    busy,
    error,
    toggle,
    start,
    cancel,
    // 走っていないうえに未計算も無ければ、何も言うことがない
    visible: running || (status !== null && status.pendingTotal > 0)
  };
}
