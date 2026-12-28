import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { backgroundTasksApi } from '../services/api/backgroundTasksApi';
import { useAuth } from './AuthContext';
import { BackgroundTaskContext, BackgroundTaskPresenceContext } from './BackgroundTaskContext';
import type { TaskSnapshot } from '../types/backgroundTasks';

/**
 * バックグラウンドタスクの進捗をアプリ全体へ配る。
 *
 * **常時ポーリングにはしない。** マウント時に 1 回だけ状態を問い合わせ、
 * 走っているものがある間だけ間隔を空けて回す。終わればまた 1 回で止まる。
 * 他のブラウザで始めた走査も、次にアプリを開いた時の 1 回で拾える。
 *
 * 全て admin 限定の API なので、非 admin では一切叩かない（403 を撒かない）。
 */

/** 走行中の取得間隔。指紋の走査は 1 件 30ms〜4.5 秒なので、これ以上細かくしても意味が無い */
const POLL_INTERVAL_MS = 2000;

const isRunning = (t: TaskSnapshot): boolean => t.status === 'running';

/** 非 admin に見せる空の一覧。参照を固定して無駄な再レンダーを作らない */
const NO_TASKS: TaskSnapshot[] = [];

export function BackgroundTaskProvider({ children }: { children: ReactNode }) {
  const { isAdmin } = useAuth();
  const [loaded, setLoaded] = useState<TaskSnapshot[]>([]);
  // refresh() の合図。値そのものに意味は無く、effect を回し直すためだけに使う
  const [refreshToken, setRefreshToken] = useState(0);

  // 非 admin は effect が一度も走らないので、状態を消すのではなく導出で塞ぐ
  // （effect の中で同期的に setState すると連鎖レンダーになる）
  const tasks = isAdmin ? loaded : NO_TASKS;
  const hasRunning = tasks.some(isRunning);

  useEffect(() => {
    if (!isAdmin) return;
    let alive = true;
    const load = async (): Promise<void> => {
      try {
        const next = await backgroundTasksApi.listBackgroundTasks();
        if (alive) setLoaded(next);
      } catch {
        // 一時的に取れなくても画面は壊さない。次のきっかけで拾い直す
      }
    };

    void load();
    // 走っていないなら 1 回で止める（アイドル時にリクエストを撒かない）
    if (!hasRunning) return () => void (alive = false);

    const timer = setInterval(() => void load(), POLL_INTERVAL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [isAdmin, hasRunning, refreshToken]);

  const refresh = useCallback(() => setRefreshToken((n) => n + 1), []);

  const cancel = useCallback(
    async (id: string) => {
      await backgroundTasksApi.cancelBackgroundTask(id);
      refresh();
    },
    [refresh]
  );

  const dismiss = useCallback(async (id: string) => {
    await backgroundTasksApi.dismissBackgroundTask(id);
    // 破棄は即座に効くので、待たずに手元からも消す（次の取得でも同じ結果になる）
    setLoaded((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const value = useMemo(
    () => ({ tasks, refresh, cancel, dismiss }),
    [tasks, refresh, cancel, dismiss]
  );

  // 有無だけを別の Context で配る。真偽値なので、アプリシェルは走査中に
  // 数秒おきの再レンダリングへ巻き込まれない（→ BackgroundTaskContext の JSDoc）
  return (
    <BackgroundTaskPresenceContext.Provider value={tasks.length > 0}>
      <BackgroundTaskContext.Provider value={value}>{children}</BackgroundTaskContext.Provider>
    </BackgroundTaskPresenceContext.Provider>
  );
}
