/**
 * 責務: コンテンツのページメタ（見開き判定・原寸サイズ・ファイル名）のフェッチと状態管理
 * 利用元: ViewerBody（画像ビューアー）
 * 依存: api.getContentPageMetas / viewerPrefetch（先行フェッチ済みならその Promise を消費）
 * 注意: contentId 変更ごとに再フェッチ。エラー時は metas を null に戻す。
 */
import { useState, useEffect } from 'react';
import { api } from '../../services/api';
import { takePageMetas } from '../../utils/viewerPrefetch';
import type { PageMeta } from './pageGrouping';

const WIDE_THRESHOLD = 1.0;

export type PageName = { container: string | null; entry: string | null };

/** CBZ エントリ名があればエントリ名、なければコンテナファイル名を返す */
export function resolvePageLabel(entry: string | null, container: string | null): string | null {
  return entry ?? container;
}

export function usePageMetas(contentId: number): {
  metas: PageMeta[] | null;
  naturalSizes: Map<number, { width: number; height: number }>;
  pageNames: Map<number, PageName>;
  isLoading: boolean;
  error: string | null;
} {
  const [metas, setMetas] = useState<PageMeta[] | null>(null);
  const [naturalSizes, setNaturalSizes] = useState<Map<number, { width: number; height: number }>>(
    new Map()
  );
  const [pageNames, setPageNames] = useState<Map<number, PageName>>(new Map());
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- フェッチ開始時の loading/error リセット
    setIsLoading(true);
    setError(null);

    (takePageMetas(contentId) ?? api.getContentPageMetas(contentId))
      .then(({ metas: raw }) => {
        if (cancelled) return;
        setMetas(
          raw.map((m) => ({
            page: m.page,
            isWide:
              m.width != null && m.height != null && m.height > 0
                ? m.width / m.height >= WIDE_THRESHOLD
                : false
          }))
        );
        const sizes = new Map<number, { width: number; height: number }>();
        const names = new Map<number, PageName>();
        for (const m of raw) {
          if (m.width != null && m.height != null) {
            sizes.set(m.page, { width: m.width, height: m.height });
          }
          names.set(m.page, { container: m.filePath, entry: m.fileName });
        }
        setNaturalSizes(sizes);
        setPageNames(names);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(String(err));
        setMetas(null);
        setNaturalSizes(new Map());
        setPageNames(new Map());
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [contentId]);

  return { metas, naturalSizes, pageNames, isLoading, error };
}
