import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { logger } from '../../../utils/logger';

const MOD = 'inbox/payments';

export interface KeyedFetchResult<T> {
  /** 今の鍵の応答。別の鍵の応答・まだ無いときは null（古い支払先の応答を返さない） */
  data: T | null;
  /** 今の鍵の最初の応答を待っている（取り直しの間は false で、前の応答を保つ） */
  isLoading: boolean;
  error: string | null;
  /** 同じ鍵で取り直す。応答が届くまで前の応答を保つ */
  reload: () => void;
  /** reload と同じ取り直しを、結果まで待てる形で行う（失敗で reject。帯の「更新」が使う） */
  refresh: () => Promise<void>;
}

interface Waiter {
  token: number;
  resolve: () => void;
  reject: (err: Error) => void;
}

/**
 * 鍵に対する非同期取得の共通部。決済の画面の 3 つの読み出しが使う。
 *
 * - **要求した鍵と結果の鍵の不一致から `isLoading` / `data` を導く**（state の「読み込み中」を effect で
 *   立てない。`docs/lessons.md`「子の effect は親の『読み込み中』より先に走る」）
 * - 鍵が変わる・アンマウントしたら、遅れて届いた古い応答を cancelled で捨てる
 * - `key === null` は取らない（引数がそろうまで）
 * - `refresh()` の待ち手は、その取り直し以降で最初に決着した取得の結果で決まる（重なったら最後の結果）。
 *   `reload()` は待ち手を作らないので、確定の後などで失敗しても受け手の無い reject を残さない
 */
export function useKeyedFetch<T>(
  key: string | null,
  fetcher: () => Promise<T>,
  fallbackError: string
): KeyedFetchResult<T> {
  const [loaded, setLoaded] = useState<{ key: string; data: T } | null>(null);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const [token, setToken] = useState(0);
  const tokenRef = useRef(0);
  const waiters = useRef<Waiter[]>([]);

  // fetcher は毎レンダー新しい関数でよい（effect の依存に入れない）
  const run = useEffectEvent(fetcher);

  useEffect(() => {
    if (key === null) return;
    let cancelled = false;
    /** この取得（token 番）以前に refresh した待ち手を決着させる */
    const settle = (err: Error | null) => {
      const done = waiters.current.filter((w) => w.token <= token);
      waiters.current = waiters.current.filter((w) => w.token > token);
      for (const w of done) {
        if (err) w.reject(err);
        else w.resolve();
      }
    };
    run()
      .then((data) => {
        if (cancelled) return;
        setLoaded({ key, data });
        setFailure(null);
        settle(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        logger.error(MOD, fallbackError, err, { key });
        const message = err instanceof Error && err.message ? err.message : fallbackError;
        setFailure({ key, message });
        settle(new Error(message));
      });
    return () => {
      cancelled = true;
    };
  }, [key, token, fallbackError]);

  const reload = useCallback(() => {
    tokenRef.current += 1;
    setToken(tokenRef.current);
  }, []);
  const refresh = useCallback(() => {
    tokenRef.current += 1;
    const mine = tokenRef.current;
    setToken(mine);
    return new Promise<void>((resolve, reject) => {
      waiters.current.push({ token: mine, resolve, reject });
    });
  }, []);

  const data = key !== null && loaded?.key === key ? loaded.data : null;
  const error = key !== null && failure?.key === key ? failure.message : null;
  return {
    data,
    isLoading: key !== null && data === null && error === null,
    error,
    reload,
    refresh
  };
}
