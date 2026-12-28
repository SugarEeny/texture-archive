import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useImportDialogTabs } from './useImportDialogTabs';

describe('useImportDialogTabs', () => {
  afterEach(() => document.body.replaceChildren());

  it('既定は items で、記事は未表示', () => {
    const { result } = renderHook(() => useImportDialogTabs());
    expect(result.current).toMatchObject({ tab: 'items', articleSeen: false });
  });

  it('article を選ぶと articleSeen が立ち、別のタブへ戻っても残る', () => {
    const { result } = renderHook(() => useImportDialogTabs());
    act(() => result.current.select('ready'));
    expect(result.current.articleSeen).toBe(false);
    act(() => result.current.select('article'));
    expect(result.current).toMatchObject({ tab: 'article', articleSeen: true });
    act(() => result.current.select('items'));
    expect(result.current).toMatchObject({ tab: 'items', articleSeen: true });
  });

  it('jumpToSet は ready へ移ってから該当行へスクロールする', () => {
    const row = document.createElement('li');
    row.id = 'collected-file-set-7';
    row.scrollIntoView = vi.fn();
    document.body.append(row);
    const { result } = renderHook(() => useImportDialogTabs());
    act(() => result.current.select('article'));
    act(() => result.current.jumpToSet(7));
    expect(result.current.tab).toBe('ready');
    expect(row.scrollIntoView).toHaveBeenCalled();
  });
});
