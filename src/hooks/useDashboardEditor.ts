/**
 * 責務: ダッシュボード編集モードの ON/OFF と、編集内容のローカル即時反映 + デバウンス保存
 * 利用元: DashboardPage（キャンバスと編集ドロワーの両方から update を呼ぶ）
 * 依存: api.putDashboard / dashboardsStore.applySummary / logger
 * 注意:
 *   - update は **まずローカルへ反映**し、600ms デバウンスして PUT する。ドラッグ中は毎フレーム
 *     呼ばれ得るので、デバウンスなしでは保存が洪水になる
 *   - 編集モードを閉じるとき・別のダッシュボードへ切り替わるとき・アンマウント時は保留中の
 *     保存を必ず flush する（デバウンス待ちのまま画面を離れて変更が消えるのを防ぐ）
 *   - **保存に失敗してもローカルの編集は巻き戻さない**。レイアウトはユーザーが手で並べた結果
 *     そのもので、巻き戻すと作業が消えるため。saveState='error' + retry() で表現する
 *     （楽観更新を巻き戻す dashboardsStore のメタ更新とは方針が異なる）
 *   - 他人の公開ダッシュボード（isOwner=false）では編集モードに入れない
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import { applySummary } from '../utils/dashboardsStore';
import { logger } from '../utils/logger';
import type { DashboardInput } from '../services/api/dashboardApi';
import type { DashboardDetail } from '../types/dashboard';

const SAVE_DEBOUNCE_MS = 600;

export type DashboardSaveState = 'idle' | 'saving' | 'error';

export interface UseDashboardEditorResult {
  isEditing: boolean;
  setIsEditing: (v: boolean) => void;
  /** ローカルへ即時反映し、デバウンスしてサーバーへ保存する */
  update: (next: DashboardDetail) => void;
  saveState: DashboardSaveState;
  /** 保存に失敗したときの手動リトライ */
  retry: () => void;
}

/** PUT はメタ + body の丸ごと差し替え。DTO 側の項目（sortOrder / isOwner 等）は送らない */
function toInput(detail: DashboardDetail): DashboardInput {
  return {
    name: detail.name,
    icon: detail.icon,
    isPublic: detail.isPublic,
    cols: detail.cols,
    fitMode: detail.fitMode,
    rowHeight: detail.rowHeight,
    rows: detail.rows,
    allowOverlap: detail.allowOverlap,
    body: detail.body
  };
}

export function useDashboardEditor(
  dashboard: DashboardDetail | null,
  setDashboard: (next: DashboardDetail) => void
): UseDashboardEditorResult {
  const [isEditingState, setIsEditingState] = useState(false);
  const [saveState, setSaveState] = useState<DashboardSaveState>('idle');
  /** デバウンス待ちの最新状態。flush の対象そのもの */
  const pendingRef = useRef<DashboardDetail | null>(null);
  /** 保存に失敗した内容（retry の再送対象） */
  const failedRef = useRef<DashboardDetail | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const save = useCallback((detail: DashboardDetail) => {
    setSaveState('saving');
    api
      .putDashboard(detail.id, toInput(detail))
      .then((saved) => {
        // サーバーが正規化したメタでサイドバーの名前・共有状態を揃える（一覧は body を持たない）
        const { body: _body, ...summary } = saved;
        applySummary(summary);
        failedRef.current = null;
        setSaveState('idle');
      })
      .catch((e) => {
        failedRef.current = detail;
        setSaveState('error');
        logger.error('dashboardEditor', 'ダッシュボードの保存に失敗しました', e);
      });
  }, []);

  /** 保留中の保存を今すぐ実行する。save が安定参照なのでこの関数も安定する */
  const flush = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const pending = pendingRef.current;
    if (!pending) return;
    pendingRef.current = null;
    save(pending);
  }, [save]);

  const update = useCallback(
    (next: DashboardDetail) => {
      setDashboard(next);
      pendingRef.current = next;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        flush();
      }, SAVE_DEBOUNCE_MS);
    },
    [setDashboard, flush]
  );

  const retry = useCallback(() => {
    // 失敗後に続きを編集していれば、そちらの方が新しいので優先して送る
    const target = pendingRef.current ?? failedRef.current;
    if (!target) return;
    pendingRef.current = null;
    failedRef.current = null;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    save(target);
  }, [save]);

  const isOwner = dashboard?.isOwner ?? false;

  const setIsEditing = useCallback(
    (v: boolean) => {
      // 他人の公開ダッシュボードは閲覧専用（サーバーも拒否するが UI 側で入口を塞ぐ）
      if (v && !isOwner) return;
      if (!v) flush();
      setIsEditingState(v);
    },
    [isOwner, flush]
  );

  const dashboardId = dashboard?.id ?? null;

  useEffect(() => {
    const id = dashboardId;
    // flush は参照が安定しているので、この cleanup が走るのは
    // 「別のダッシュボードへ切り替わったとき」と「アンマウント」だけ
    return () => {
      if (id) flush();
    };
  }, [dashboardId, flush]);

  return {
    // 所有者でなくなった場合に編集状態が残らないよう、表に出す値は常に所有者判定と AND を取る
    isEditing: isEditingState && isOwner,
    setIsEditing,
    update,
    saveState,
    retry
  };
}
