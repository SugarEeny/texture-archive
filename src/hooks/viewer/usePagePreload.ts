/**
 * 責務: 現在ページの前後（layout に応じて 2〜3 ページ分）の画像を `<img>` ではなく
 *       `new Image()` で先読みする。ページ送りをスムーズにするための素朴な事前フェッチ
 * 利用元: useViewerOrchestrator
 * 依存: services/api の getContentPageUrl
 * 注意: 未表示の psd ページ（hidden）は先読みしない。統合画像を持たずプレースホルダーの
 *       ままなので取得する意味が無い（表示した後は通常のページとして先読み対象になる）
 */
import { useEffect } from 'react';
import { api } from '../../services/api';
import type { ViewerLayout } from '../../types/viewer';
import type { PageQuality } from '../../types/pageQuality';

export function usePagePreload(
  id: number,
  pageNumber: number,
  totalPages: number,
  layout: ViewerLayout,
  quality: PageQuality,
  hidden: ReadonlySet<number>
) {
  useEffect(() => {
    const range = layout === 'spread' ? 3 : 2;
    const imgs: HTMLImageElement[] = [];
    for (let delta = -range; delta <= range; delta++) {
      if (delta === 0) continue;
      const n = pageNumber + delta;
      if (n < 1 || n > totalPages) continue;
      if (hidden.has(n)) continue;
      const img = new Image();
      img.src = api.getContentPageUrl(id, n, quality);
      imgs.push(img);
    }
    return () =>
      imgs.forEach((img) => {
        img.src = '';
      });
  }, [id, pageNumber, totalPages, layout, quality, hidden]);
}
