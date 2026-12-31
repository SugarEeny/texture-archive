import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import { logger } from '../../utils/logger';

export interface LoadedState<T> {
  /** いまの key の結果。取り直しの間は前の値を保つ */
  data: T | null;
  /** 最初の 1 回だけ true（取り直しでは立てない） */
  isLoading: boolean;
  error: string | null;
  reload: () => void;
}

/**
 * 責務: key ごとに 1 回取得し、reload で画面を崩さずに取り直す
 * 利用元: フォルダからの取り込みの各フック・画面
 * 依存: logger
 * 注意: key が null の間は取得しない。前の key の結果と、追い越された古い応答は返さない。
 */
export function useLoaded<T>(key: string | null, load: () => Promise<T>): LoadedState<T> {
  const [revision, setRevision] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; data: T } | null>(null);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const runLoad = useEffectEvent(load);

  useEffect(() => {
    if (key === null) return;
    let isStale = false;
    runLoad()
      .then((data) => {
        if (isStale) return;
        setLoaded({ key, data });
        setFailure(null);
      })
      .catch((err: unknown) => {
        if (isStale) return;
        logger.warn('folderImport/useLoaded', 'Failed to load', { key, err });
        setFailure({ key, message: err instanceof Error ? err.message : '取得に失敗しました' });
      });
    return () => {
      isStale = true;
    };
  }, [key, revision]);

  const reload = useCallback(() => setRevision((r) => r + 1), []);
  const isCurrent = loaded !== null && loaded.key === key;
  const error = failure !== null && failure.key === key ? failure.message : null;
  return {
    data: isCurrent ? loaded.data : null,
    isLoading: key !== null && !isCurrent && error === null,
    error,
    reload
  };
}
