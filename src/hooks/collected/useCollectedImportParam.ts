import { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { COLLECTED_PARAM, readCollectedParam } from '../../utils/collected/collectedRoutes';

/**
 * `?collected=<id>` を最初のレンダーで一度だけ読む。
 *
 * 読んだ後は clear() でクエリを剥がす（保存 → resetForm のあとに同じ URL で開き直さないため）。
 * id は state に保持するので、剥がしたあとも候補の取得は続く。
 * Context ではなく URL にしたのは、リロードで消えず、編集ページに Provider が要らないから
 */
export function useCollectedImportParam(): { collectedId: number | null; clear: () => void } {
  const [searchParams, setSearchParams] = useSearchParams();
  const [collectedId] = useState(() => readCollectedParam(searchParams));

  const clear = useCallback(() => {
    setSearchParams(
      (prev) => {
        if (!prev.has(COLLECTED_PARAM)) return prev;
        const next = new URLSearchParams(prev);
        next.delete(COLLECTED_PARAM);
        return next;
      },
      { replace: true }
    );
  }, [setSearchParams]);

  return { collectedId, clear };
}
