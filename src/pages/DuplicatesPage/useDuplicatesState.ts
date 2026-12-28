import { useCallback, useEffect, useState } from 'react';
import { api } from '@/services/api';
import type { DuplicateDismissal, DuplicatePair, DuplicateScanStats } from '@/types/duplicates';

export type DuplicatesTab = 'candidates' | 'dismissed';

/**
 * 重複整理画面の状態。
 *
 * **スキャン結果はサーバに保存されない**（画面を開くたびに索引から作り直す）ので、
 * 破壊的な操作のあとは必ず取り直す。**楽観更新はしない** — 消えたはずの作品が
 * 一覧に残っている状態を作らないため、`await` → 再取得 → バナーの順で進める。
 */
export function useDuplicatesState() {
  const [pairs, setPairs] = useState<DuplicatePair[]>([]);
  const [stats, setStats] = useState<DuplicateScanStats | null>(null);
  const [dismissals, setDismissals] = useState<DuplicateDismissal[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<DuplicatesTab>('candidates');
  const [activePair, setActivePair] = useState<DuplicatePair | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setError(null);
    try {
      // 却下一覧はスキャン結果に依存しないので並列に取る
      const [scan, list] = await Promise.all([
        api.scanDuplicates({ signal }),
        api.getDuplicateDismissals()
      ]);
      if (signal?.aborted === true) return;
      setPairs(scan.pairs);
      setStats(scan.stats);
      setDismissals(list);
    } catch (e) {
      // 画面を離れたことによる打ち切りはエラーとして見せない
      if (signal?.aborted === true) return;
      setError(e instanceof Error ? e.message : '重複候補の取得に失敗しました');
    } finally {
      if (signal?.aborted !== true) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    // スキャンは重い。画面を離れたら打ち切る
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  /** 破壊的でない操作も含め、結果を出す前に必ず取り直す */
  const runAndReload = useCallback(
    async (op: () => Promise<void>, done: string, fallback: string) => {
      setBusy(true);
      setError(null);
      setMessage(null);
      try {
        await op();
        await load();
        setMessage(done);
      } catch (e) {
        setError(e instanceof Error ? e.message : fallback);
      } finally {
        // 戻し忘れるとボタンが永久に disabled になるので必ず finally で戻す
        setBusy(false);
      }
    },
    [load]
  );

  const dismiss = useCallback(
    (pair: DuplicatePair) =>
      runAndReload(
        async () => {
          await api.dismissDuplicatePair(pair.a.id, pair.b.id);
        },
        `「${pair.a.title}」と「${pair.b.title}」を候補から除外`,
        '却下の登録に失敗しました'
      ),
    [runAndReload]
  );

  const undismiss = useCallback(
    (dismissal: DuplicateDismissal) =>
      runAndReload(
        async () => {
          await api.undismissDuplicatePair(dismissal.a.id, dismissal.b.id);
        },
        `「${dismissal.a.title}」と「${dismissal.b.title}」を候補に復帰`,
        '却下の取り消しに失敗しました'
      ),
    [runAndReload]
  );

  /** 整理の実行が成功したとき。モーダルを閉じ、取り直してからバナーを出す */
  const handleDone = useCallback(
    (done: string) => {
      setActivePair(null);
      // 実行そのものはモーダル側で終わっている。ここは取り直しとバナーだけ
      void runAndReload(() => Promise.resolve(), done, '再取得に失敗しました');
    },
    [runAndReload]
  );

  return {
    pairs,
    stats,
    dismissals,
    isLoading,
    busy,
    tab,
    setTab,
    activePair,
    openCompare: useCallback((pair: DuplicatePair) => setActivePair(pair), []),
    closeCompare: useCallback(() => setActivePair(null), []),
    rescan: useCallback(() => void load(), [load]),
    dismiss: useCallback((pair: DuplicatePair) => void dismiss(pair), [dismiss]),
    undismiss: useCallback(
      (dismissal: DuplicateDismissal) => void undismiss(dismissal),
      [undismiss]
    ),
    handleDone,
    error,
    clearError: useCallback(() => setError(null), []),
    message,
    clearMessage: useCallback(() => setMessage(null), [])
  };
}
