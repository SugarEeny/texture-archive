import { useCallback, useEffect, useRef, useState } from 'react';
import { inboxApplyApi, ALL_FIELDS } from '../../services/api/inboxApplyApi';
import type {
  ApplyFieldSwitches,
  ApplyFilter,
  ApplyOptions,
  RowPlan
} from '../../services/api/inboxApplyApi';
import { logger } from '../../utils/logger';

const MOD = 'inbox/applyPlan';

/** 1 回に読む明細の件数。既定はこの1ページだけ見せ、押されたら続きを読む */
export const PLAN_PAGE_SIZE = 100;

export interface ApplyPlanState {
  /** 対象の総数（全件）。明細は読み込んだ分だけ */
  total: number;
  rows: RowPlan[];
  isLoading: boolean;
  /** 続きがあるか */
  hasMore: boolean;
  error: string | null;
}

/**
 * 一括反映の計画。**計画を作るコストは実行と同じ**（採録と作品を1件ずつ突き合わせる）ので、
 * 既定では先頭 1 ページだけ読み、「すべて読み込む」で続きを順に取る。
 *
 * 集計（何がいくつ入るか）は**読み込んだ範囲**で出す。全件の正確な内訳が要るなら
 * 最後まで読み込んでもらう（画面のラベルもそれに合わせて変える）。
 */
export function useApplyPlan(filter: ApplyFilter, options: ApplyOptions) {
  const [state, setState] = useState<ApplyPlanState>({
    total: 0,
    rows: [],
    isLoading: true,
    hasMore: false,
    error: null
  });
  /**
   * **条件は「値」で見る。** 呼び出し側が毎レンダー新しいオブジェクトを渡しても
   * 取り直しが暴走しないように、依存を参照ではなく JSON 化した鍵にする
   * （メモ化を呼び出し側の作法に頼ると、忘れた瞬間に無限ループになる）。
   * 応答の取り違えも同じ鍵で弾く（古い条件の結果が新しい条件を上書きしない）。
   */
  const requestKey = JSON.stringify({ filter, options });
  const keyRef = useRef(requestKey);
  keyRef.current = requestKey;
  const paramsRef = useRef({ filter, options });
  paramsRef.current = { filter, options };

  const load = useCallback(async (offset: number) => {
    const key = keyRef.current;
    try {
      const res = await inboxApplyApi.getApplyPlan({
        ...paramsRef.current,
        offset,
        limit: PLAN_PAGE_SIZE
      });
      if (keyRef.current !== key) return;
      setState((prev) => {
        const rows = offset === 0 ? res.rows : [...prev.rows, ...res.rows];
        return {
          total: res.total,
          rows,
          isLoading: false,
          hasMore: offset + PLAN_PAGE_SIZE < res.total,
          error: null
        };
      });
    } catch (err) {
      if (keyRef.current !== key) return;
      logger.error(MOD, '計画の取得に失敗', err);
      setState((prev) => ({
        ...prev,
        isLoading: false,
        error: err instanceof Error ? err.message : '反映する内容を取得できませんでした'
      }));
    }
  }, []);

  useEffect(() => {
    setState((prev) => ({ ...prev, isLoading: true }));
    void load(0);
    // 値が同じなら取り直さない（requestKey が唯一の依存）
  }, [load, requestKey]);

  /** 続きを1ページ読む。**読み込んだ分だけ集計が増える** */
  const loadMore = useCallback(async () => {
    setState((prev) => ({ ...prev, isLoading: true }));
    await load(state.rows.length);
  }, [load, state.rows.length]);

  return { ...state, loadMore, reload: () => void load(0) };
}

/** 基本情報の子項目。親チェックはこの集合を一括で切り替える */
export const BASIC_FIELD_KEYS = [
  'title',
  'publisher',
  'series',
  'volNumber',
  'releaseDate',
  'url',
  'contentType',
  'maturityRating'
] as const satisfies readonly (keyof ApplyFieldSwitches)[];

export const DEFAULT_APPLY_OPTIONS: ApplyOptions = { fields: ALL_FIELDS, overwrite: false };
