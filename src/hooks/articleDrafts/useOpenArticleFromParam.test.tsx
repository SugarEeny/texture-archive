import { describe, it, expect } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { ArticleDraftsProvider } from '../../contexts/ArticleDraftsProvider';
import { useArticleDraftsList } from '../../contexts/ArticleDraftsContext';
import { useArticleTab } from './useArticleTab';
import { readArticleParam, useOpenArticleFromParam } from './useOpenArticleFromParam';

const SEEDED = [
  { articleId: 11, label: 'A' },
  { articleId: 12, label: 'B' }
];

function setup(search: string, seeded = SEEDED) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={[`/contents/7/edit${search}`]}>
      <ArticleDraftsProvider initialSummaries={seeded}>{children}</ArticleDraftsProvider>
    </MemoryRouter>
  );
  return renderHook(
    () => {
      const tab = useArticleTab([]);
      useOpenArticleFromParam(tab.openTab);
      return { tab, list: useArticleDraftsList(), location: useLocation() };
    },
    { wrapper }
  );
}

describe('readArticleParam', () => {
  it('id / new / 無効 / 無し', () => {
    expect(readArticleParam(new URLSearchParams('article=12'))).toEqual({
      present: true,
      target: 12
    });
    expect(readArticleParam(new URLSearchParams('article=new'))).toEqual({
      present: true,
      target: 'new'
    });
    expect(readArticleParam(new URLSearchParams('article=abc'))).toEqual({
      present: true,
      target: null
    });
    expect(readArticleParam(new URLSearchParams('article=0'))).toEqual({
      present: true,
      target: null
    });
    expect(readArticleParam(new URLSearchParams(''))).toEqual({ present: false });
  });
});

describe('useOpenArticleFromParam', () => {
  it('?article=<id>: seed 済みの下書きを選んで記事タブを開き、クエリを消す', async () => {
    const { result } = setup('?article=12');
    await waitFor(() => expect(result.current.location.search).toBe(''));
    expect(result.current.tab.open).toBe(true);
    const picked = result.current.list.items.find((i) => i.articleId === 12);
    expect(result.current.list.activeKey).toBe(picked?.key);
  });

  it('?article=new: 新しい child の下書きを作って記事タブを開く', async () => {
    const { result } = setup('?article=new');
    await waitFor(() => expect(result.current.location.search).toBe(''));
    expect(result.current.tab.open).toBe(true);
    expect(result.current.list.items).toHaveLength(3);
    const created = result.current.list.items.find((i) => i.articleId === null);
    expect(result.current.list.activeKey).toBe(created?.key);
    expect(result.current.list.actions.getDrafts().at(-1)?.target).toBe('child');
  });

  it('無効な id は無視して通常表示。クエリは消す', async () => {
    const { result } = setup('?article=abc');
    await waitFor(() => expect(result.current.location.search).toBe(''));
    expect(result.current.tab.open).toBe(false);
    expect(result.current.list.items).toHaveLength(2);
  });

  it('存在しない記事 id も無視する', async () => {
    const { result } = setup('?article=999');
    await waitFor(() => expect(result.current.location.search).toBe(''));
    expect(result.current.tab.open).toBe(false);
    expect(result.current.list.activeKey).toBeNull();
  });

  it('?article= が無ければ何もしない', () => {
    const { result } = setup('?x=1');
    expect(result.current.tab.open).toBe(false);
    expect(result.current.location.search).toBe('?x=1');
  });

  it('他のクエリは残す', async () => {
    const { result } = setup('?article=11&x=1');
    await waitFor(() => expect(result.current.location.search).toBe('?x=1'));
    expect(result.current.tab.open).toBe(true);
  });
});
