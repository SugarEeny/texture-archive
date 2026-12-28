/**
 * 責務: 統計 API 1 本ぶんの取得（ロード状態 / 日本語エラー / 403 の握り潰し / 再取得）。
 * 利用元: useStatsQueries.ts の 7 本
 * 依存: services/api/statsApi の isStatsForbiddenError
 * 注意: **403 を error にしない。** `/stats/money` と金額系ランキングは非 admin では必ず
 *       403 になるので、エラー扱いにすると一般ユーザーの画面にエラーが出続ける。
 *       `forbidden` を立てて「その節ごと出さない」を呼び出し側に選ばせる。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { isStatsForbiddenError } from '../services/api/statsApi';

export interface StatsResourceResult<T> {
  data: T | null;
  isLoading: boolean;
  /** 見せてよい失敗だけが入る（403 は入らない） */
  error: string | null;
  /** 権限不足。エラーではなく「表示しない」の合図 */
  forbidden: boolean;
  reload: () => Promise<void>;
}

/**
 * `fetcher` の参照が変わるたびに取り直す。呼び出し側は必ず useCallback で
 * **プリミティブだけを依存**にした関数を渡すこと（オブジェクト literal を依存にすると
 * 再レンダーのたびに集計 API を叩く）。
 */
export function useStatsResource<T>(
  fetcher: () => Promise<T>,
  fallback = '統計の取得に失敗しました'
): StatsResourceResult<T> {
  const [data, setData] = useState<T | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  // 期間を素早く切り替えると応答が前後する。最後に投げた要求以外は捨てる
  const seqRef = useRef(0);

  const load = useCallback(async () => {
    const seq = ++seqRef.current;
    setIsLoading(true);
    setError(null);
    try {
      const result = await fetcher();
      if (seq !== seqRef.current) return;
      setData(result);
      setForbidden(false);
    } catch (e) {
      if (seq !== seqRef.current) return;
      if (isStatsForbiddenError(e)) {
        setData(null);
        setForbidden(true);
        return;
      }
      setData(null);
      // forbidden と error は排他。403 の後に別の失敗が来たら「見せない」から「見せる」へ戻す
      setForbidden(false);
      // 通信断で fetch が投げる TypeError は英語（'Failed to fetch'）なので出さない
      setError(e instanceof Error && !(e instanceof TypeError) ? e.message : fallback);
    } finally {
      if (seq === seqRef.current) setIsLoading(false);
    }
  }, [fetcher, fallback]);

  useEffect(() => {
    void load();
  }, [load]);

  return { data, isLoading, error, forbidden, reload: load };
}
