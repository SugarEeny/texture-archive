import { useCallback, useEffect, useState } from 'react';
import { api } from '../../services/api';
import type { CollectedItem, MatchCandidate } from '../../services/api/inboxApi';
import { logger } from '../../utils/logger';

const MOD = 'inbox/collectedCandidates';

interface UseCollectedCandidatesResult {
  candidates: MatchCandidate[];
  isLoading: boolean;
  error: string | null;
  /** attach → getCollected の順で呼び、取り直した1件を返す（失敗は null） */
  adopt: (contentId: number) => Promise<CollectedItem | null>;
  dismissed: boolean;
  dismiss: () => void;
}

/**
 * 採録1件に対する似た作品の候補（右パネル用）。未紐付け（`linkedContent === null`）の
 * ときだけ引く — 既に鍵を持つ採録は突き合わせるまでもない。
 *
 * `dismiss` はこの選択の間だけ候補を閉じる（覚えない。選択が変わったら戻る）。
 * `adopt` は値を書かず鍵を入れるだけ（一括反映と同じ役割分担。`useMatchCandidates.link` 参照）
 */
export function useCollectedCandidates(item: CollectedItem | null): UseCollectedCandidatesResult {
  const id = item?.id ?? null;
  const shouldFetch = item !== null && item.linkedContent === null;

  const [loaded, setLoaded] = useState<{ id: number; candidates: MatchCandidate[] } | null>(null);
  const [failure, setFailure] = useState<{ id: number; message: string } | null>(null);
  // 「どの id を却下したか」で持つ（真偽値の state を effect でリセットしない）。
  // 選択が変わると dismissedId とは一致しなくなるので自動的に戻る
  const [dismissedId, setDismissedId] = useState<number | null>(null);

  useEffect(() => {
    if (!shouldFetch || id === null) return;
    let cancelled = false;
    api
      .getCollectedCandidates(id)
      .then((res) => {
        if (cancelled) return;
        setLoaded({ id, candidates: res.candidates });
        setFailure(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        logger.error(MOD, '似た作品の取得に失敗', err, { id });
        setFailure({
          id,
          message:
            err instanceof Error && err.message ? err.message : '似た作品の取得に失敗しました'
        });
      });
    return () => {
      cancelled = true;
    };
  }, [shouldFetch, id]);

  const matchesCurrent = loaded?.id === id;
  const candidates = shouldFetch && matchesCurrent ? loaded.candidates : [];
  const error = shouldFetch && failure?.id === id ? failure.message : null;
  const isLoading = shouldFetch && !matchesCurrent && error === null;

  const adopt = useCallback(
    async (contentId: number): Promise<CollectedItem | null> => {
      if (item === null) return null;
      const { platform, externalId } = item;
      try {
        await api.attachCollected({ platform, externalId, contentId, recordPurchase: false });
        return await api.getCollected(item.id);
      } catch (err) {
        logger.error(MOD, '採録の紐付けに失敗', err, { id: item.id, contentId });
        setFailure({
          id: item.id,
          message: err instanceof Error && err.message ? err.message : '採録の紐付けに失敗しました'
        });
        return null;
      }
    },
    [item]
  );

  const dismiss = useCallback(() => setDismissedId(id), [id]);

  return {
    candidates,
    isLoading,
    error,
    adopt,
    dismissed: id !== null && dismissedId === id,
    dismiss
  };
}
