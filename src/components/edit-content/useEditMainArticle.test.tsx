import { describe, it, expect } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ArticleDraftsProvider } from '../../contexts/ArticleDraftsProvider';
import { useArticleDraftsList } from '../../contexts/ArticleDraftsContext';
import { useEditMainArticle } from './useEditMainArticle';

const withMain = ({ children }: { children: ReactNode }) => (
  <ArticleDraftsProvider
    initialSummaries={[
      { articleId: 1, label: '', target: 'main' },
      { articleId: 11, label: '子', target: 'child' }
    ]}
  >
    {children}
  </ArticleDraftsProvider>
);

function setup(props: { isArticle: boolean; onMainTab: boolean }, wrapper = withMain) {
  return renderHook(() => ({ main: useEditMainArticle(props), list: useArticleDraftsList() }), {
    wrapper
  });
}

describe('useEditMainArticle', () => {
  it('本体が記事で本体のタブなら有効。既定は「情報」', () => {
    const { result } = setup({ isArticle: true, onMainTab: true });
    expect(result.current.main.active).toBe(true);
    expect(result.current.main.view).toBe('info');
    expect(result.current.main.bodyActive).toBe(false);
  });

  it('本体が記事でない / 本体のタブでないなら無効', () => {
    expect(setup({ isArticle: false, onMainTab: true }).result.current.main.active).toBe(false);
    expect(setup({ isArticle: true, onMainTab: false }).result.current.main.active).toBe(false);
  });

  it('seed された本体の下書きが無ければ無効（作成はしない）', () => {
    const { result } = setup({ isArticle: true, onMainTab: true }, ({ children }) => (
      <ArticleDraftsProvider>{children}</ArticleDraftsProvider>
    ));
    expect(result.current.main.active).toBe(false);
    expect(result.current.list.items).toHaveLength(0);
  });

  it('本体のタブを見ている間は本体の下書きを選び、「本文」でエディタを描いてよい', async () => {
    const { result } = setup({ isArticle: true, onMainTab: true });
    act(() => result.current.main.setView('body'));
    await waitFor(() => expect(result.current.main.bodyReady).toBe(true));
    const main = result.current.list.items.find((i) => i.target === 'main');
    expect(result.current.list.activeKey).toBe(main?.key);
  });

  it('本文は読み込み前なので未保存の印は出ない', () => {
    const { result } = setup({ isArticle: true, onMainTab: true });
    expect(result.current.main.bodyUnsaved).toBe(false);
  });
});
