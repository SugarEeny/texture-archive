import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useBookmarkListExcerptSync } from './useBookmarkListExcerptSync';
import type { DocBlock, DocumentModel } from '../../../utils/document/documentModel';

const syncMock = vi.hoisted(() => vi.fn());
vi.mock('../../../services/api', () => ({ api: { syncBookmarkListExcerpts: syncMock } }));

function makeModel(text: string): DocumentModel {
  const blocks: DocBlock[] =
    text === '' ? [] : [{ type: 'paragraph', offset: 0, text, rubies: [], decorations: [] }];
  return { blocks, totalLength: text.length, toc: [], images: new Map() };
}

const BM = [{ id: 5, positionStart: 0 }];

describe('useBookmarkListExcerptSync', () => {
  beforeEach(() => {
    syncMock.mockReset();
    syncMock.mockResolvedValue({ updated: 0 });
  });

  it('model が null なら送らない', () => {
    renderHook(() => useBookmarkListExcerptSync({ contentId: 1, model: null, bookmarks: BM }));
    expect(syncMock).not.toHaveBeenCalled();
  });

  it('ブックマークが 0 件なら送らない', () => {
    const model = makeModel('本文');
    renderHook(() => useBookmarkListExcerptSync({ contentId: 1, model, bookmarks: [] }));
    expect(syncMock).not.toHaveBeenCalled();
  });

  it('抜粋と章名を計算して送り、再レンダーでは再送しない', () => {
    const model = makeModel('はじまりの本文');
    const { rerender } = renderHook(() =>
      useBookmarkListExcerptSync({ contentId: 1, model, bookmarks: BM })
    );
    rerender();
    expect(syncMock).toHaveBeenCalledTimes(1);
    expect(syncMock).toHaveBeenCalledWith(1, [
      { bookmarkId: 5, excerpt: 'はじまりの本文', chapterTitle: null }
    ]);
  });

  it('model が変われば送り直す', () => {
    const { rerender } = renderHook(
      ({ model }: { model: DocumentModel }) =>
        useBookmarkListExcerptSync({ contentId: 1, model, bookmarks: BM }),
      { initialProps: { model: makeModel('旧') } }
    );
    rerender({ model: makeModel('新') });
    expect(syncMock).toHaveBeenCalledTimes(2);
    expect(syncMock.mock.calls[1][1][0].excerpt).toBe('新');
  });

  it('excerpt が空（本文が空）のものは除き、全部除かれたら送らない', () => {
    renderHook(() =>
      useBookmarkListExcerptSync({ contentId: 1, model: makeModel(''), bookmarks: BM })
    );
    expect(syncMock).not.toHaveBeenCalled();
  });

  it('失敗しても投げない', async () => {
    syncMock.mockRejectedValue(new Error('x'));
    const model = makeModel('本文');
    expect(() =>
      renderHook(() => useBookmarkListExcerptSync({ contentId: 1, model, bookmarks: BM }))
    ).not.toThrow();
    await Promise.resolve();
  });
});
