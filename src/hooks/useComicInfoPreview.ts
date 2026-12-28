/**
 * 責務: ComicInfo.xml プレビュー（DB → XML 組み立て結果）のフェッチと状態管理
 * 利用元: ComicInfoPreviewModal
 * 依存: api.getComicInfoPreview
 * 注意: open が true の間だけ取得する。閉じている間は投げない。open が false に戻ったら
 *       前回の結果を残さず捨てる（再度開いたときに古い作品の内容が一瞬見えるのを防ぐ）。
 *       reload() は cbz への書き込み後の取り直し用（reloadKey を進めて effect を再実行する）。
 */
import { useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import type { ComicInfoPreviewResponse } from '../types/comicInfo';

export function useComicInfoPreview(
  contentId: number,
  open: boolean
): {
  data: ComicInfoPreviewResponse | null;
  isLoading: boolean;
  error: string | null;
  reload: () => void;
} {
  const [data, setData] = useState<ComicInfoPreviewResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    if (!open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 閉じたときに前回の結果を残さない
      setData(null);
      setIsLoading(false);
      setError(null);
      return;
    }
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    api
      .getComicInfoPreview(contentId)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch(() => {
        if (!cancelled) setError('ComicInfo のプレビューを取得できませんでした');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [contentId, open, reloadKey]);

  return { data, isLoading, error, reload };
}
