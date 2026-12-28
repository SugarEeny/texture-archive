import { useEffect, useState } from 'react';
import { api } from '@/services/api';
import type { TagIconCandidate } from '@/services/api';

interface Result {
  items: TagIconCandidate[];
  total: number;
  error: string | null;
}

export interface TagIconCandidatesApi {
  items: TagIconCandidate[];
  total: number;
  loading: boolean;
  error: string | null;
}

const EMPTY: TagIconCandidate[] = [];

/** 「作品から選ぶ」の候補。`open` の間だけ取得し、閉じたら捨てる（開き直すたびに取り直す） */
export function useTagIconCandidates(tagId: number, open: boolean): TagIconCandidatesApi {
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const load = async () => {
      try {
        const r = await api.getTagIconCandidates(tagId);
        if (!cancelled) setResult({ items: r.items, total: r.total, error: null });
      } catch (e: unknown) {
        if (cancelled) return;
        const message = e instanceof Error ? e.message : '画像候補の取得に失敗しました';
        setResult({ items: EMPTY, total: 0, error: message });
      }
    };
    void load();
    return () => {
      cancelled = true;
      setResult(null);
    };
  }, [tagId, open]);

  return {
    items: result?.items ?? EMPTY,
    total: result?.total ?? 0,
    loading: open && result === null,
    error: result?.error ?? null
  };
}
