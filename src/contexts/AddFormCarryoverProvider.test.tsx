import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { AddFormCarryoverProvider } from './AddFormCarryoverProvider';
import { useAddFormCarryover, type CarryoverPayload } from './AddFormCarryoverContext';

const wrapper = ({ children }: { children: ReactNode }) => (
  <AddFormCarryoverProvider>{children}</AddFormCarryoverProvider>
);

const payload = (over: Partial<CarryoverPayload> = {}): CarryoverPayload => ({
  title: '題',
  score: null,
  contentTypeId: '',
  maturityRatingId: '',
  platformId: '',
  releaseDate: '',
  description: '',
  creators: [],
  tags: [],
  fileSlots: [],
  ...over
});
const drafts = { drafts: [], activeKey: null };

describe('AddFormCarryoverProvider', () => {
  it('description も持ち越される', () => {
    const { result } = renderHook(() => useAddFormCarryover(), { wrapper });
    result.current.setPending(payload({ description: '紹介文' }));
    expect(result.current.consume()?.description).toBe('紹介文');
  });

  it('consume は従来どおり 1 度読むと消え、記事の下書きは含まれない', () => {
    const { result } = renderHook(() => useAddFormCarryover(), { wrapper });
    result.current.setPending(payload({ articleDrafts: drafts }));
    const first = result.current.consume();
    expect(first?.title).toBe('題');
    expect(first).not.toHaveProperty('articleDrafts');
    expect(result.current.consume()).toBeNull();
  });

  it('記事の下書きは consume が先に走っても peek で読め、peek は何度でも同じ値（純粋）', () => {
    const { result } = renderHook(() => useAddFormCarryover(), { wrapper });
    result.current.setPending(payload({ articleDrafts: drafts }));
    result.current.consume();
    expect(result.current.peekArticleDrafts()).toBe(drafts);
    expect(result.current.peekArticleDrafts()).toBe(drafts);
  });

  it('clearArticleDrafts で消える。下書きの無い持ち越しは前の下書きを残さない', () => {
    const { result } = renderHook(() => useAddFormCarryover(), { wrapper });
    result.current.setPending(payload({ articleDrafts: drafts }));
    result.current.clearArticleDrafts();
    expect(result.current.peekArticleDrafts()).toBeNull();
    result.current.setPending(payload({ articleDrafts: drafts }));
    result.current.setPending(payload());
    expect(result.current.peekArticleDrafts()).toBeNull();
  });
});
