import { describe, it, expect } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ArticleDraftsProvider } from '../../contexts/ArticleDraftsProvider';
import { useArticleDraftsList } from '../../contexts/ArticleDraftsContext';
import { EMPTY_ARTICLE_FORM } from '../../utils/articleForm';
import type { ArticleDraft } from '../../utils/articleDrafts/articleDraftSummary';
import { useApplyCollectedDrafts } from './useApplyCollectedDrafts';

const wrapper = ({ children }: { children: ReactNode }) => (
  <ArticleDraftsProvider>{children}</ArticleDraftsProvider>
);

const collected = (key: string): ArticleDraft => {
  const form = { ...EMPTY_ARTICLE_FORM, title: key, body: `本文${key}` };
  return {
    key,
    articleId: null,
    origin: 'collectedPost',
    collectedId: 12,
    form,
    initial: form,
    target: 'child',
    summary: { label: key },
    removed: false
  };
};

function setup() {
  return renderHook(() => ({ apply: useApplyCollectedDrafts(), list: useArticleDraftsList() }), {
    wrapper
  });
}
const keys = (r: ReturnType<typeof setup>) => r.result.current.list.items.map((i) => i.key);

describe('useApplyCollectedDrafts', () => {
  it('記事本文を下書きに入れる', () => {
    const r = setup();
    act(() => r.result.current.apply([collected('p1')]));
    expect(keys(r)).toEqual(['p1']);
    expect(r.result.current.list.items.every((i) => i.dirty)).toBe(true);
  });

  it('再確定: 触っていない下書きは置き換わる', () => {
    const r = setup();
    act(() => r.result.current.apply([collected('p1')]));
    act(() => r.result.current.apply([collected('p2')]));
    expect(keys(r)).toEqual(['p2']);
  });

  it('再確定: 触った下書きは残る', () => {
    const r = setup();
    act(() => r.result.current.apply([collected('p1')]));
    act(() => r.result.current.list.actions.edit('p1', { body: '編集した' }));
    act(() => r.result.current.apply([collected('p2')]));
    expect(keys(r)).toEqual(['p1', 'p2']);
    expect(r.result.current.list.actions.getDrafts()[0].form?.body).toBe('編集した');
  });

  it('解除（空で反映）: 触っていない下書きは消え、触った下書きは残る', () => {
    const r = setup();
    act(() => r.result.current.apply([collected('p1')]));
    act(() => r.result.current.list.actions.edit('p1', { body: '編集した' }));
    act(() => r.result.current.apply([]));
    expect(keys(r)).toEqual(['p1']);
  });

  it('手書きの下書きには触らない', () => {
    const r = setup();
    act(() => {
      r.result.current.list.actions.add();
    });
    act(() => r.result.current.apply([collected('p1')]));
    act(() => r.result.current.apply([]));
    expect(r.result.current.list.items).toHaveLength(1);
    expect(r.result.current.list.items[0].origin).toBe('manual');
  });
});
