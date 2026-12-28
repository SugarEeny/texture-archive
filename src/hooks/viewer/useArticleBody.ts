/**
 * 責務: 記事の本文（.md）を GET /api/contents/:id/document/file から text() で読む。
 * 利用元: ArticleViewerBody
 * 依存: services/apiFetch / services/api/http (API_BASE) / utils/logger
 * 注意:
 *   - 結果は「どの要求への応答か」の鍵を添えて持つ。作品の切り替えで古い応答が届いても、
 *     鍵が現在と違えば読み込み中として扱い捨てる（effect 内で同期 setState しない）。
 *   - 404 は本文が無い扱い（'missing'）。それ以外の失敗は 'error'。
 *   - fileIndex が null（本文ファイル無し・md 以外）なら要求せず 'none'。
 *   - 進捗・しおり・accessedAt は持たない。
 */
import { useEffect, useState } from 'react';
import { API_BASE } from '../../services/api/http';
import { apiFetch } from '../../services/apiFetch';
import { logger } from '../../utils/logger';

export type ArticleBodyState =
  | { status: 'none' }
  | { status: 'loading' }
  | { status: 'ready'; body: string }
  | { status: 'missing' }
  | { status: 'error' };

type Settled = Exclude<ArticleBodyState, { status: 'none' | 'loading' }>;

export function useArticleBody(contentId: number, fileIndex: number | null): ArticleBodyState {
  const key = fileIndex === null ? null : `${contentId}:${fileIndex}`;
  const [settled, setSettled] = useState<{ key: string; result: Settled } | null>(null);

  useEffect(() => {
    if (key === null || fileIndex === null) return;
    let cancelled = false;
    (async () => {
      let result: Settled;
      try {
        const res = await apiFetch(
          `${API_BASE}/contents/${contentId}/document/file?fileIndex=${fileIndex}`
        );
        if (res.status === 404) result = { status: 'missing' };
        else if (!res.ok) throw new Error(`HTTP ${res.status}`);
        else result = { status: 'ready', body: await res.text() };
      } catch (e) {
        logger.error('useArticleBody', '記事本文の読み込みに失敗しました', {
          contentId,
          fileIndex,
          error: String(e)
        });
        result = { status: 'error' };
      }
      if (!cancelled) setSettled({ key, result });
    })();
    return () => {
      cancelled = true;
    };
  }, [contentId, fileIndex, key]);

  if (key === null) return { status: 'none' };
  if (settled?.key !== key) return { status: 'loading' };
  return settled.result;
}
