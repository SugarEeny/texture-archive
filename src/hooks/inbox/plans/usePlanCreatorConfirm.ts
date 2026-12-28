import { useCallback, useRef, useState } from 'react';
import { api } from '../../../services/api';
import type { PlanCreatorItem } from '../../../services/api/inboxPlansApi';
import {
  describePlanConfirmResult,
  planCreatorKeyOf
} from '../../../utils/plans/planCreatorFilter';
import { logger } from '../../../utils/logger';

const MOD = 'inbox/plans';

interface Params {
  /** 見ているクリエイター。無ければ null */
  item: PlanCreatorItem | null;
  /** 選んでいるマスタのクリエイター（`useCreatorChoice`）。無ければ null */
  creatorId: number | null;
  /** 成功したら一覧を取り直す（一覧の再取得） */
  reload: () => void;
  /** 成功したときに呼ぶ（件数の取り直しなど。呼び出し側が決める） */
  onConfirmed?: () => void;
}

/**
 * クリエイターを確定して、届いたプランをまとめて登録する。選択は外から受ける（`useCreatorChoice`）。
 *
 * - **確定**: 選択が無ければ何もしない。実行中の二重押しは ref で止める。成功したら結果の文を出し、
 *   一覧を取り直して `onConfirmed` を呼ぶ。失敗は `error` に出す。
 * - 結果・エラーも、確定したクリエイターに結びつけて持つ（別の人を見たら出さない）。
 *   選び直したら `resetOutcome()` で消せる。
 */
export function usePlanCreatorConfirm({ item, creatorId, reload, onConfirmed }: Params) {
  const itemKey = item === null ? null : planCreatorKeyOf(item);
  const [outcome, setOutcome] = useState<{
    key: string;
    message: string | null;
    error: string | null;
  } | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const runningRef = useRef(false);

  const resetOutcome = useCallback(() => setOutcome(null), []);

  const confirm = useCallback(async () => {
    if (item === null || itemKey === null || creatorId === null) return;
    if (runningRef.current) return;
    runningRef.current = true;
    setIsConfirming(true);
    setOutcome(null);
    try {
      const res = await api.confirmPlanCreator({
        platformId: item.platformId,
        creatorExternalId: item.creatorExternalId,
        creatorId: creatorId
      });
      setOutcome({ key: itemKey, message: describePlanConfirmResult(res), error: null });
      reload();
      onConfirmed?.();
    } catch (err) {
      logger.error(MOD, 'プランの登録に失敗しました', err, { key: itemKey });
      const message =
        err instanceof Error && err.message ? err.message : 'プランの登録に失敗しました';
      setOutcome({ key: itemKey, message: null, error: message });
    } finally {
      runningRef.current = false;
      setIsConfirming(false);
    }
  }, [item, itemKey, creatorId, reload, onConfirmed]);

  const shown = outcome !== null && outcome.key === itemKey ? outcome : null;
  return {
    confirm,
    resetOutcome,
    isConfirming,
    message: shown?.message ?? null,
    error: shown?.error ?? null
  };
}
