/**
 * 責務: 差分グループ（作品内の同じ絵の表情・服・文字違いのページの束）の取得・手直し・再計算
 * 利用元: useViewerOrchestrator
 * 依存: api.getDiffGroups / api.updateDiffGroups / api.recomputeDiffGroups /
 *       viewerPrefetch（takeDiffGroups）
 * 注意: `usePageAttributes` と同型にする。contentId と組で state を持ち、id が違う間は
 *       空（loaded=false）を返す。バリアント切替・読了後の遷移で画面を作り直さずに
 *       作品だけ切り替わるため、前の作品のデータを新しい作品に混ぜないための措置
 *       （effect で state を空にするより導出の方が隙間が無い）。
 *       楽観更新はしない — `edit` / `recompute` はサーバの応答で data を丸ごと
 *       置き換える。失敗時は data を保ったまま false / エラー内容を返す（呼び出し側が
 *       確認ダイアログ等を出す）。loaded は「この作品の取得が終わった」旗（失敗しても
 *       data=null で確定するので true）。
 */
import { useState, useEffect, useCallback } from 'react';
import { api } from '../../services/api';
import { ApiError } from '../../services/apiFetch';
import { takeDiffGroups } from '../../utils/viewerPrefetch';
import type {
  DiffGroupPageRef,
  DiffGroupsResponse,
  DiffGroupsStatus
} from '../../types/diffGroups';

export type DiffGroupsRecomputeOutcome =
  | { ok: true; truncated: boolean; pageCount: number }
  | { ok: false; reason: 'conflict' | 'error' };

const EMPTY_GROUPS: DiffGroupsResponse['groups'] = [];
const EMPTY_MEMBERS: number[] = [];

export function useDiffGroups(contentId: number) {
  const [store, setStore] = useState<{
    contentId: number;
    data: DiffGroupsResponse | null;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (takeDiffGroups(contentId) ?? api.getDiffGroups(contentId))
      .then((data) => {
        if (!cancelled) setStore({ contentId, data });
      })
      .catch(() => {
        // 取得失敗は「差分グループなし」として続行する（この作品は機能を使えないだけ）
        if (!cancelled) setStore({ contentId, data: null });
      });
    return () => {
      cancelled = true;
    };
  }, [contentId]);

  const loaded = store?.contentId === contentId;
  const data = loaded ? store.data : null;
  const groups = data?.groups ?? EMPTY_GROUPS;
  const memberContentIds = data?.memberContentIds ?? EMPTY_MEMBERS;
  const status: DiffGroupsStatus | null = data?.status ?? null;
  const edited = data?.edited ?? false;

  const reload = useCallback(async (): Promise<void> => {
    try {
      const res = await api.getDiffGroups(contentId);
      setStore({ contentId, data: res });
    } catch {
      setStore({ contentId, data: null });
    }
  }, [contentId]);

  const edit = useCallback(
    async (op: 'merge' | 'remove', pages: DiffGroupPageRef[]): Promise<boolean> => {
      try {
        const res = await api.updateDiffGroups(contentId, { op, pages });
        setStore({ contentId, data: res });
        return true;
      } catch {
        // 失敗時は data を変えない（サーバの応答が唯一の正なので、勝手に楽観反映しない）
        return false;
      }
    },
    [contentId]
  );

  const recompute = useCallback(
    async (discardEdits?: boolean): Promise<DiffGroupsRecomputeOutcome> => {
      try {
        const res = await api.recomputeDiffGroups(
          contentId,
          discardEdits !== undefined ? { discardEdits } : undefined
        );
        setStore({ contentId, data: res });
        return { ok: true, truncated: res.truncated, pageCount: res.pageCount };
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          return { ok: false, reason: 'conflict' };
        }
        return { ok: false, reason: 'error' };
      }
    },
    [contentId]
  );

  return { loaded, data, groups, memberContentIds, status, edited, edit, recompute, reload };
}
