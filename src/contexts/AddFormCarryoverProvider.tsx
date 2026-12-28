import { useRef, useState, useCallback } from 'react';
import { AddFormCarryoverContext, type CarryoverPayload } from './AddFormCarryoverContext';
import type { ArticleDraftsState } from '../utils/articleDrafts/articleDraftsReducer';

export function AddFormCarryoverProvider({ children }: { children: React.ReactNode }) {
  const [, forceUpdate] = useState(0);
  const pendingRef = useRef<Omit<CarryoverPayload, 'articleDrafts'> | null>(null);
  // 記事の下書きは consume の対象から外して別に持つ（consume が先に走っても失われない）
  const draftsRef = useRef<ArticleDraftsState | null>(null);

  const setPending = useCallback((p: CarryoverPayload) => {
    const { articleDrafts, ...rest } = p;
    pendingRef.current = rest;
    draftsRef.current = articleDrafts ?? null;
    forceUpdate((n) => n + 1);
  }, []);

  const consume = useCallback((): Omit<CarryoverPayload, 'articleDrafts'> | null => {
    const payload = pendingRef.current;
    pendingRef.current = null;
    return payload;
  }, []);

  const peekArticleDrafts = useCallback(() => draftsRef.current, []);
  const clearArticleDrafts = useCallback(() => {
    draftsRef.current = null;
  }, []);

  return (
    <AddFormCarryoverContext.Provider
      value={{ setPending, consume, peekArticleDrafts, clearArticleDrafts }}
    >
      {children}
    </AddFormCarryoverContext.Provider>
  );
}
