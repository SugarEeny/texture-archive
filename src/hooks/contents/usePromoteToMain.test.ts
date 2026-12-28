import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

vi.mock('../../services/api', () => ({ api: { promoteContent: vi.fn() } }));

import { api } from '../../services/api';
import { usePromoteToMain, type PromoteRequest } from './usePromoteToMain';

const promoteContent = vi.mocked(api.promoteContent);
const REQUEST: PromoteRequest = { targetId: 7, items: [] };
const RESULT = { mainId: 7, previousMainId: 3, rewrittenArticles: 0, failedArticleIds: [] };

// 波括弧が要る: mock を返すと vitest が後始末の関数として呼んでしまう
beforeEach(() => {
  promoteContent.mockReset();
});

describe('usePromoteToMain', () => {
  it('open で request が入り、close で消える', () => {
    const { result } = renderHook(() => usePromoteToMain({ onPromoted: vi.fn() }));
    act(() => result.current.open(REQUEST));
    expect(result.current.request).toBe(REQUEST);
    act(() => result.current.close());
    expect(result.current.request).toBeNull();
  });

  it('confirm は対象を送り、成功すると閉じて onPromoted に結果を渡す', async () => {
    promoteContent.mockResolvedValue(RESULT);
    const onPromoted = vi.fn();
    const { result } = renderHook(() => usePromoteToMain({ onPromoted }));
    act(() => result.current.open(REQUEST));
    act(() => result.current.confirm());
    await waitFor(() => expect(onPromoted).toHaveBeenCalledWith(RESULT));
    expect(promoteContent).toHaveBeenCalledWith(7);
    expect(result.current.request).toBeNull();
    expect(result.current.submitting).toBe(false);
  });

  it('失敗するとダイアログを開いたまま error を出し、onPromoted は呼ばない', async () => {
    promoteContent.mockRejectedValue(new Error('実体の貸し借りがある作品は入れ替えられません'));
    const onPromoted = vi.fn();
    const { result } = renderHook(() => usePromoteToMain({ onPromoted }));
    act(() => result.current.open(REQUEST));
    act(() => result.current.confirm());
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.error).toBe('実体の貸し借りがある作品は入れ替えられません');
    expect(result.current.request).toBe(REQUEST);
    expect(onPromoted).not.toHaveBeenCalled();
  });

  it('送信中は二重に送らず、閉じることもできない', async () => {
    let resolve: (v: typeof RESULT) => void = () => {};
    promoteContent.mockReturnValue(new Promise((r) => (resolve = r)));
    const { result } = renderHook(() => usePromoteToMain({ onPromoted: vi.fn() }));
    act(() => result.current.open(REQUEST));
    act(() => result.current.confirm());
    act(() => result.current.confirm());
    act(() => result.current.close());
    expect(promoteContent).toHaveBeenCalledTimes(1);
    expect(result.current.submitting).toBe(true);
    expect(result.current.request).toBe(REQUEST);
    await act(async () => resolve(RESULT));
    expect(result.current.submitting).toBe(false);
  });

  it('open し直すと前回の error は消える', async () => {
    promoteContent.mockRejectedValue(new Error('x'));
    const { result } = renderHook(() => usePromoteToMain({ onPromoted: vi.fn() }));
    act(() => result.current.open(REQUEST));
    act(() => result.current.confirm());
    await waitFor(() => expect(result.current.error).toBe('x'));
    act(() => result.current.open(REQUEST));
    expect(result.current.error).toBeNull();
  });

  it('本文の張り替えに失敗した記事があれば開いたまま failedCount を出し、閉じた時に onPromoted を呼ぶ', async () => {
    const withFailed = { ...RESULT, failedArticleIds: [4, 5] };
    promoteContent.mockResolvedValue(withFailed);
    const onPromoted = vi.fn();
    const { result } = renderHook(() => usePromoteToMain({ onPromoted }));
    act(() => result.current.open(REQUEST));
    act(() => result.current.confirm());
    await waitFor(() => expect(result.current.failedCount).toBe(2));
    expect(result.current.request).toBe(REQUEST);
    expect(onPromoted).not.toHaveBeenCalled();
    act(() => result.current.close());
    expect(onPromoted).toHaveBeenCalledWith(withFailed);
    expect(result.current.request).toBeNull();
    expect(result.current.failedCount).toBe(0);
  });
});
