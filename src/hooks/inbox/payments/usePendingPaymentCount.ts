import { useCallback, useEffect, useState } from 'react';
import { api } from '../../../services/api';
import { logger } from '../../../utils/logger';

/**
 * 未取り込みの決済の件数（入口の件数表示用）。**補助情報**なので、失敗しても黙って null
 * （入口が壊れない）。0 は 0 のまま返し、隠すかどうかは表示側が決める。
 * 取り直し（`reload`）が失敗したら前の件数を保つ。
 */
export function usePendingPaymentCount() {
  const [count, setCount] = useState<number | null>(null);
  const [token, setToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api
      .getPendingPaymentCount()
      .then((n) => {
        if (!cancelled) setCount(n);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          logger.warn('inbox/payments', '未取り込みの決済の件数を取得できませんでした', { err });
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const reload = useCallback(() => setToken((t) => t + 1), []);
  return { count, reload };
}
