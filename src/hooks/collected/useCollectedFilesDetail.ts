import { useEffect, useState } from 'react';
import { api } from '../../services/api';
import type { CollectedFilesDetail } from '../../../server/helpers/inbox/collectedDtoTypes';
import { logger } from '../../utils/logger';

const MOD = 'collected/filesDetail';

export interface CollectedFilesDetailState {
  /** 取れた詳細。取得中・失敗・id が null のときは null */
  detail: CollectedFilesDetail | null;
  /** 今の id について取り終えた（成功・失敗のどちらでも true）。待ってから描く呼び出し側が使う */
  settled: boolean;
}

/**
 * 採録の作品ファイルの詳細（ファイル名入り）を 1 回取る。`collectedId` が null なら取らない。
 * 結果は取得した id と対で持ち、今の id と一致するものだけ返す（古い採録の応答が後から来ても使わない）。
 * 失敗は detail が null のまま settled になる（呼び出し側は要約ベースで動く）
 */
export function useCollectedFilesDetail(collectedId: number | null): CollectedFilesDetailState {
  const [loaded, setLoaded] = useState<{
    id: number;
    detail: CollectedFilesDetail | null;
  } | null>(null);

  useEffect(() => {
    if (collectedId === null) return;
    let cancelled = false;
    Promise.resolve()
      .then(() => api.getCollectedFiles(collectedId))
      .then((detail) => {
        if (!cancelled) setLoaded({ id: collectedId, detail });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        logger.warn(MOD, '作品ファイルの詳細を取得できませんでした', { err });
        setLoaded({ id: collectedId, detail: null });
      });
    return () => {
      cancelled = true;
    };
  }, [collectedId]);

  return loaded !== null && loaded.id === collectedId
    ? { detail: loaded.detail, settled: true }
    : { detail: null, settled: false };
}
