import { useCallback, useEffect, useSyncExternalStore } from 'react';
import {
  subscribeCustomViews,
  getCustomViews,
  ensureCustomViewsLoaded,
  saveCustomViews
} from '../utils/customViewsStore';
import { safeRandomUUID } from '../utils/uuid';
import { duplicateViewAt, moveViewBy } from '../utils/customViewList';
import { DEFAULT_VIEW_ICON } from '../utils/viewIcons';
import type { CustomView } from '../types/customView';
import type { ContentsViewSettings } from '../types/contentsView';

/** 未取得（null）のときに返す固定参照。毎回 [] を作ると購読側が無駄に再レンダーする */
const EMPTY: CustomView[] = [];

/**
 * カスタムビュー一覧と、その CRUD。
 *
 * 一覧はモジュールストア（customViewsStore）が単一の真実で、サイドバーとドロワーが同じ配列を見る。
 * 配列の順序が表示順を兼ねるため、追加・更新・削除はいずれも配列を作り直して丸ごと保存する。
 * 保存は楽観更新なので、呼び出し側は完了を待たずに画面を進めてよい。
 */
export function useCustomViews() {
  const stored = useSyncExternalStore(subscribeCustomViews, getCustomViews);

  useEffect(() => {
    void ensureCustomViewsLoaded();
  }, []);

  const views = stored ?? EMPTY;

  /** 新しいビューを作って保存し、作ったビューを返す（呼び出し側が遷移に使う） */
  const createView = useCallback(
    (name: string, query: string, view: ContentsViewSettings): CustomView => {
      const created: CustomView = {
        id: safeRandomUUID(),
        name,
        icon: DEFAULT_VIEW_ICON,
        query,
        view
      };
      void saveCustomViews([...views, created]);
      return created;
    },
    [views]
  );

  const updateView = useCallback(
    (id: string, patch: Partial<Omit<CustomView, 'id'>>) => {
      void saveCustomViews(views.map((v) => (v.id === id ? { ...v, ...patch } : v)));
    },
    [views]
  );

  /** 指定ビューの複製を元の直下へ追加する（アイコン・条件・表示設定はそのまま） */
  const duplicateView = useCallback(
    (id: string) => {
      void saveCustomViews(duplicateViewAt(views, id, safeRandomUUID()));
    },
    [views]
  );

  /** 指定ビューを 1 つ上（-1）/ 下（+1）へ動かす。端なら配列が変わらないので保存しない */
  const moveView = useCallback(
    (id: string, delta: -1 | 1) => {
      const next = moveViewBy(views, id, delta);
      if (next !== views) void saveCustomViews(next);
    },
    [views]
  );

  const deleteView = useCallback(
    (id: string) => {
      void saveCustomViews(views.filter((v) => v.id !== id));
    },
    [views]
  );

  return {
    views,
    isLoaded: stored !== null,
    createView,
    updateView,
    duplicateView,
    moveView,
    deleteView
  };
}
