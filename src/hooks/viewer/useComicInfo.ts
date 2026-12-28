/**
 * 責務: cbz 同梱 ComicInfo（見開き指定・表紙種別・章名・綴じ方向）のフェッチと状態管理
 * 利用元: useViewerOrchestrator（画像ビューアー）
 * 依存: api.getContentComicInfo / viewerPrefetch（先行フェッチ済みならその Promise を消費）
 * 注意: ComicInfo は補助情報なので、失敗しても comicInfo を null に落として縮退するだけで
 *       エラー表示はしない（従来の自動判定でビューアーは問題なく開ける）。
 *       採用されなかった理由は logger に流す。UI では「効いていない」ことが
 *       見分けられないため、切り分けの手掛かりをここでしか残せない。
 */
import { useState, useEffect } from 'react';
import { api } from '../../services/api';
import { takeComicInfo } from '../../utils/viewerPrefetch';
import { logger } from '../../utils/logger';
import type { ComicInfo, ComicInfoReason } from '../../types/comicInfo';

export function useComicInfo(contentId: number): {
  comicInfo: ComicInfo | null;
  reason: ComicInfoReason;
  isLoading: boolean;
} {
  const [comicInfo, setComicInfo] = useState<ComicInfo | null>(null);
  const [reason, setReason] = useState<ComicInfoReason>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- フェッチ開始時の loading リセット
    setIsLoading(true);

    (takeComicInfo(contentId) ?? api.getContentComicInfo(contentId))
      .then((res) => {
        if (cancelled) return;
        setComicInfo(res.comicInfo);
        setReason(res.reason);
        // 'not-found' / 'unsupported' は ComicInfo を持たない大多数の作品で通る道なので黙る
        if (res.reason === 'page-count-mismatch' || res.reason === 'parse-error') {
          logger.info('comicInfo', 'ComicInfo を採用しなかった', {
            contentId,
            reason: res.reason
          });
        }
      })
      .catch(() => {
        if (cancelled) return;
        setComicInfo(null);
        setReason(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [contentId]);

  return { comicInfo, reason, isLoading };
}
