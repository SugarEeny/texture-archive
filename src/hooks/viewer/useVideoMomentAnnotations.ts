/**
 * 責務: 動画のモーメント単位注釈（評価・タグ）の状態管理と保存（楽観的更新）
 * 利用元: VideoViewerBody（→ VideoViewerModals）
 * 依存: api.getMomentAnnotations / api.saveMomentAnnotation / viewerPrefetch（先行フェッチ済みならその Promise を消費）
 * 注意: マウント時に全注釈を一括フェッチし Map<'${fileIndex}:${positionMs}', MomentAnnotation> で保持。
 *       曲単位の注釈（positionMs が null / save に 'file'）は鍵 '${fileIndex}:file'。
 *       save は楽観的更新—サーバ失敗時は再フェッチなし（再読込で戻る）。
 */
import { useState, useEffect } from 'react';
import { api, type MomentAnnotation } from '../../services/api';
import { takeMomentAnnotations } from '../../utils/viewerPrefetch';

export type MomentAnnotationMap = Map<string, MomentAnnotation>;

type TagInput = { id?: number | null; name?: string };

/** キー: `${fileIndex}:${positionMs}`。曲単位（null / 'file'）は `${fileIndex}:file` */
function toKey(fileIndex: number, positionMs: number | 'file' | null): string {
  return `${fileIndex}:${positionMs ?? 'file'}`;
}

export function useVideoMomentAnnotations(contentId: number) {
  const [annotations, setAnnotations] = useState<MomentAnnotationMap>(new Map());

  useEffect(() => {
    let cancelled = false;
    (takeMomentAnnotations(contentId) ?? api.getMomentAnnotations(contentId))
      .then((list) => {
        if (cancelled) return;
        setAnnotations(new Map(list.map((a) => [toKey(a.fileIndex, a.positionMs), a])));
      })
      .catch(() => {
        // フェッチ失敗は無視（注釈なし状態で継続）
      });
    return () => {
      cancelled = true;
    };
  }, [contentId]);

  async function save(
    fileIndex: number,
    positionMs: number | 'file',
    data: { score?: number | null; tags?: TagInput[] }
  ): Promise<void> {
    const key = toKey(fileIndex, positionMs);

    // 楽観的更新
    setAnnotations((prev) => {
      const next = new Map(prev);
      const existing = prev.get(key) ?? {
        fileIndex,
        positionMs: positionMs === 'file' ? null : positionMs,
        score: null,
        tags: []
      };
      const optimistic: MomentAnnotation = {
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
        next.delete(key);
      } else {
        next.set(key, optimistic);
      }
      return next;
    });

    try {
      const result = await api.saveMomentAnnotation(contentId, fileIndex, positionMs, data);
      setAnnotations((prev) => {
        const next = new Map(prev);
        const resultKey = toKey(result.fileIndex, result.positionMs);
        if (result.score === null && result.tags.length === 0) {
          next.delete(resultKey);
        } else {
          next.set(resultKey, result);
        }
        return next;
      });
    } catch {
      // 失敗時はロールバックなし（再読込で戻る）
    }
  }

  return { annotations, save };
}
