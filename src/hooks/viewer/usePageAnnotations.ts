/**
 * 責務: ページ単位の注釈（評価・タグ）の状態管理と保存（楽観的更新）
 * 利用元: ContentsReadPage (ViewerBody)
 * 依存: api.getPageAnnotations / api.savePageAnnotation
 * 注意: マウント時に全注釈を一括フェッチし Map<page, PageAnnotation> で保持。
 *       save は楽観的更新—サーバ失敗時は再フェッチなし（再読込で戻る）。
 */
import { useState, useEffect } from 'react';
import { api, type PageAnnotation } from '../../services/api';

export type PageAnnotationMap = Map<number, PageAnnotation>;

type TagInput = { id?: number | null; name?: string };

export function usePageAnnotations(contentId: number) {
  const [annotations, setAnnotations] = useState<PageAnnotationMap>(new Map());

  useEffect(() => {
    let cancelled = false;
    api
      .getPageAnnotations(contentId)
      .then((list) => {
        if (cancelled) return;
        setAnnotations(new Map(list.map((a) => [a.page, a])));
      })
      .catch(() => {
        // フェッチ失敗は無視（注釈なし状態で継続）
      });
    return () => {
      cancelled = true;
    };
  }, [contentId]);

  async function save(
    page: number,
    data: { score?: number | null; tags?: TagInput[] }
  ): Promise<void> {
    // 楽観的更新
    setAnnotations((prev) => {
      const next = new Map(prev);
      const existing = prev.get(page) ?? { page, score: null, tags: [] };
      const optimistic: PageAnnotation = {
        ...existing,
        score: data.score !== undefined ? data.score : existing.score,
        tags:
          data.tags !== undefined
            ? data.tags
                .filter((t) => t.name || t.id)
                .map((t) => ({ id: t.id ?? 0, title: t.name ?? '' }))
            : existing.tags
      };
      const isEmpty = optimistic.score === null && optimistic.tags.length === 0;
      if (isEmpty) {
        next.delete(page);
      } else {
        next.set(page, optimistic);
      }
      return next;
    });

    try {
      const result = await api.savePageAnnotation(contentId, page, data);
      setAnnotations((prev) => {
        const next = new Map(prev);
        if (result.score === null && result.tags.length === 0) {
          next.delete(result.page);
        } else {
          next.set(result.page, result);
        }
        return next;
      });
    } catch {
      // 失敗時はロールバックなし（再読込で戻る）
    }
  }

  return { annotations, save };
}
