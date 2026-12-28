import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api';
import { logger } from '../utils/logger';
import type { DashboardDetail } from '../types/dashboard';

/**
 * 責務: ダッシュボード1件（body 込み）の取得と、編集中のローカル状態の保持
 * 利用元: DashboardPage
 * 依存: api.getDashboard / logger（一覧は dashboardsStore が別管理）
 * 注意: 一覧（dashboardsStore）は body を持たない。中身が要るのはページを開いた1件だけなので、
 *       サイドバーに他ユーザーの公開ダッシュボードが並んでも中身までは運ばれない。
 *       状態を「どの ID を読み終えたか」の1つにまとめているのは、effect 内で同期 setState を
 *       しないため（react-hooks/set-state-in-effect）。isLoading / error は ID との突き合わせで導く。
 *       reload() は読み込み済みの表示を保ったまま裏で取り直す（更新のたびに画面が空にならない）。
 */
interface LoadedState {
  id: string;
  dashboard: DashboardDetail | null;
  error: string | null;
}

export interface UseDashboardDetailResult {
  dashboard: DashboardDetail | null;
  setDashboard: (next: DashboardDetail) => void;
  isLoading: boolean;
  error: string | null;
  reload: () => void;
}

export function useDashboardDetail(dashboardId: string | undefined): UseDashboardDetailResult {
  const [loaded, setLoaded] = useState<LoadedState | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  const setDashboard = useCallback((next: DashboardDetail) => {
    setLoaded({ id: next.id, dashboard: next, error: null });
  }, []);

  useEffect(() => {
    if (!dashboardId) return;
    let cancelled = false;
    api
      .getDashboard(dashboardId)
      .then((detail) => {
        if (!cancelled) setLoaded({ id: dashboardId, dashboard: detail, error: null });
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        logger.error('dashboard', 'ダッシュボードの取得に失敗しました', e, { dashboardId });
        setLoaded({
          id: dashboardId,
          dashboard: null,
          error: 'ダッシュボードを読み込めませんでした'
        });
      });
    return () => {
      cancelled = true;
    };
  }, [dashboardId, reloadKey]);

  const isCurrent = !!dashboardId && loaded?.id === dashboardId;
  return {
    dashboard: isCurrent ? (loaded?.dashboard ?? null) : null,
    setDashboard,
    isLoading: !!dashboardId && !isCurrent,
    error: isCurrent ? (loaded?.error ?? null) : null,
    reload
  };
}
