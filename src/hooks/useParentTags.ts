import { useCallback, useState } from 'react';
import type { ParentTagEntry } from '@/components/master/TagParentPanel';

/**
 * 選んだ親タグと、主の親（名前の横に出る親）。最初に選んだ親が主の親になり、後から選び直せる。
 * 初期値は最初の描画のものだけを使う（別のタグへ替えるときは `key` で作り直す）。
 */
export function useParentTags(
  initialParents: ParentTagEntry[] = [],
  initialPrimaryId: number | null = null
) {
  const [{ parents, primaryId }, setState] = useState({
    parents: initialParents,
    primaryId: initialPrimaryId
  });

  const addParent = useCallback(({ id, name, primaryParentTitle }: ParentTagEntry) => {
    setState((prev) =>
      prev.parents.some((t) => t.id === id)
        ? prev
        : {
            parents: [...prev.parents, { id, name, primaryParentTitle }],
            primaryId: prev.parents.length === 0 ? id : prev.primaryId
          }
    );
  }, []);

  const removeParent = useCallback((id: number) => {
    setState((prev) => ({
      parents: prev.parents.filter((t) => t.id !== id),
      primaryId: prev.primaryId === id ? null : prev.primaryId
    }));
  }, []);

  const setPrimaryId = useCallback((id: number | null) => {
    setState((prev) => ({ ...prev, primaryId: id }));
  }, []);

  return { parents, primaryId, addParent, removeParent, setPrimaryId };
}

export type ParentTagsApi = ReturnType<typeof useParentTags>;
