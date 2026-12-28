import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';

const mocks = vi.hoisted(() => ({ getArticleBody: vi.fn(), getContent: vi.fn() }));
vi.mock('../../services/api', () => ({ api: mocks }));

import { ArticleDraftsProvider } from '../../contexts/ArticleDraftsProvider';
import { useArticleDraftEditor, useArticleDraftsList } from '../../contexts/ArticleDraftsContext';
import { useArticleDraftBody } from './useArticleDraftBody';

/** 子の作品のメタ（GET /contents/:id の一部） */
const meta = (id: number) => ({
  id,
  label: `t${id}`,
  url: null,
  releaseDate: null,
  releasedAt: null
});

const wrapper = ({ children }: { children: ReactNode }) => (
  <ArticleDraftsProvider
    initialSummaries={[
      { articleId: 1, label: 'one' },
      { articleId: 2, label: 'two' },
      { articleId: 10, label: '', target: 'main' }
    ]}
  >
    {children}
  </ArticleDraftsProvider>
);

const useAll = () => ({
  body: useArticleDraftBody(10),
  list: useArticleDraftsList(),
  editor: useArticleDraftEditor()
});

beforeEach(() => {
  mocks.getArticleBody.mockReset();
  mocks.getContent.mockReset().mockImplementation(async (id: number) => meta(id));
});

describe('useArticleDraftBody', () => {
  it('未読み込みの下書きを選ぶと 1 回だけ取得して loaded になる', async () => {
    mocks.getArticleBody.mockResolvedValue('本文1');
    const { result } = renderHook(useAll, { wrapper });
    expect(result.current.body.status).toBe('ready');
    act(() => result.current.list.actions.select('existing-1'));
    expect(result.current.body.status).toBe('loading');
    await waitFor(() => expect(result.current.body.status).toBe('ready'));
    expect(result.current.editor.form?.body).toBe('本文1');
    expect(result.current.editor.form?.title).toBe('t1');
    expect(mocks.getArticleBody).toHaveBeenCalledTimes(1);
    expect(mocks.getArticleBody).toHaveBeenCalledWith(1);
    expect(mocks.getContent).toHaveBeenCalledWith(1);
    expect(result.current.list.items[0].dirty).toBe(false);
  });

  it('速く切り替えても古い応答が別の下書きへ入らない', async () => {
    let resolve1: (v: unknown) => void = () => {};
    mocks.getArticleBody.mockImplementation((id: number) =>
      id === 1 ? new Promise((r) => (resolve1 = r)) : Promise.resolve('本文2')
    );
    const { result } = renderHook(useAll, { wrapper });
    act(() => result.current.list.actions.select('existing-1'));
    act(() => result.current.list.actions.select('existing-2'));
    await waitFor(() => expect(result.current.editor.form?.body).toBe('本文2'));
    await act(async () => {
      resolve1('本文1');
      await Promise.resolve();
    });
    const drafts = result.current.list.actions.getDrafts();
    expect(drafts.find((d) => d.key === 'existing-1')?.form).toBeNull();
    expect(drafts.find((d) => d.key === 'existing-2')?.form?.body).toBe('本文2');
  });

  it('取得に失敗したら failed・retry で取り直せる', async () => {
    mocks.getArticleBody.mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce('ok');
    const { result } = renderHook(useAll, { wrapper });
    act(() => result.current.list.actions.select('existing-1'));
    await waitFor(() => expect(result.current.body.status).toBe('failed'));
    act(() => result.current.body.retry());
    await waitFor(() => expect(result.current.body.status).toBe('ready'));
    expect(result.current.editor.form?.body).toBe('ok');
  });

  it('新規の下書き・選択なしでは取得しない', () => {
    const { result } = renderHook(useAll, { wrapper });
    act(() => {
      result.current.list.actions.add();
    });
    expect(result.current.body.status).toBe('ready');
    expect(mocks.getArticleBody).not.toHaveBeenCalled();
  });

  it('contentId が無ければ（追加ページ）未読み込みでも取得しない', () => {
    const useWithoutContent = () => ({
      body: useArticleDraftBody(undefined),
      list: useArticleDraftsList()
    });
    const { result } = renderHook(useWithoutContent, { wrapper });
    act(() => result.current.list.actions.select('existing-1'));
    expect(result.current.body.status).toBe('ready');
    expect(mocks.getArticleBody).not.toHaveBeenCalled();
  });

  it('本体の下書き（articleId が作品自身）は本文だけ読み、メタは取らない', async () => {
    mocks.getArticleBody.mockResolvedValue('本体の本文');
    const { result } = renderHook(useAll, { wrapper });
    act(() => result.current.list.actions.select('existing-10'));
    await waitFor(() => expect(result.current.body.status).toBe('ready'));
    expect(result.current.editor.form).toEqual({
      title: '',
      body: '本体の本文',
      sourceUrl: '',
      publishedAt: ''
    });
    expect(mocks.getContent).not.toHaveBeenCalled();
  });

  it('.md が無い（本文が null）なら空の本文として読み込み済みにする', async () => {
    mocks.getArticleBody.mockResolvedValue(null);
    const { result } = renderHook(useAll, { wrapper });
    act(() => result.current.list.actions.select('existing-10'));
    await waitFor(() => expect(result.current.body.status).toBe('ready'));
    expect(result.current.editor.form?.body).toBe('');
    expect(result.current.list.items.find((i) => i.articleId === 10)?.loaded).toBe(true);
    expect(result.current.list.items.find((i) => i.articleId === 10)?.dirty).toBe(false);
  });

  it('子のメタ（label / url / 公開日）が欄に入る', async () => {
    mocks.getArticleBody.mockResolvedValue('b');
    mocks.getContent.mockResolvedValue({
      id: 2,
      label: '題',
      url: 'https://a.example/',
      releaseDate: '2026-03-05T00:00:00.000Z',
      releasedAt: null
    });
    const { result } = renderHook(useAll, { wrapper });
    act(() => result.current.list.actions.select('existing-2'));
    await waitFor(() => expect(result.current.body.status).toBe('ready'));
    expect(result.current.editor.form).toEqual({
      title: '題',
      body: 'b',
      sourceUrl: 'https://a.example/',
      publishedAt: '2026-03-05T00:00'
    });
  });
});
