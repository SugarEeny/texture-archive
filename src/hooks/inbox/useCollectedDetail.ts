import { useEffect, useState } from 'react';
import type { CollectedItem, CollectedResolved } from '../../services/api/inboxApi';
import { loadCollectedResolved } from '../../utils/collected/collectedResolvedCache';
import { logger } from '../../utils/logger';

const MOD = 'inbox/collectedDetail';

interface UseCollectedDetailResult {
  resolved: CollectedResolved | null;
  isLoading: boolean;
  error: string | null;
}

/**
 * 選択中の採録の resolved（似た作品候補・購入額・対応表で引けた id）を引く。
 * 骨格（サムネ・題名・状態などの item 本体）は呼び出し側が先に描くので、ここは resolved だけを
 * 持つ。古い選択の応答が新しい選択の表示を上書きしないよう、id が一致する結果だけを返す。
 * 同じ id のまま rev が進んだら取り直す（呼び出し側がキャッシュを捨ててから進める）。取り直している
 * 間は前の値を出し続け（isLoading を立てない）、取り直しに失敗しても前の値を保ち logger にだけ残す
 */
export function useCollectedDetail(item: CollectedItem | null, rev = 0): UseCollectedDetailResult {
  const id = item?.id ?? null;
  const [loaded, setLoaded] = useState<{ id: number; resolved: CollectedResolved } | null>(null);
  const [failure, setFailure] = useState<{ id: number; message: string } | null>(null);

  useEffect(() => {
    if (id === null) return;
    let cancelled = false;
    loadCollectedResolved(id)
      .then((resolved) => {
        if (cancelled) return;
        setLoaded({ id, resolved });
        setFailure(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        logger.error(MOD, '採録の解決に失敗', err, { id });
        setFailure({
          id,
          message: err instanceof Error && err.message ? err.message : '採録の解決に失敗しました'
        });
      });
    return () => {
      cancelled = true;
    };
  }, [id, rev]);

  const resolved = loaded?.id === id ? loaded.resolved : null;
  // 前の値があるなら（取り直しの失敗を含め）エラーにしない
  const error = resolved === null && failure?.id === id ? failure.message : null;
  return { resolved, isLoading: id !== null && resolved === null && error === null, error };
}
