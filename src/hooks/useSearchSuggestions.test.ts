import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSearchSuggestions } from './useSearchSuggestions';
import { api } from '../services/api';
import type { SearchSuggestions } from '../services/api';

vi.mock('../services/api', () => ({
  api: { getSearchSuggestions: vi.fn() }
}));

const emptySuggestions: SearchSuggestions = {
  contents: [],
  publishers: [],
  creators: [],
  series: []
};
const mockSuggestions: SearchSuggestions = {
  contents: [{ id: 1, title: '漫画A', thumbnailUrl: null, contentTypeId: 'manga' }],
  publishers: [{ id: 10, name: '出版社A', iconPath: null }],
  creators: [{ id: 20, name: 'クリエイターA', iconPath: null }],
  series: []
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useSearchSuggestions', () => {
  it('クエリが空の場合は fetch しない', async () => {
    const { result } = renderHook(() => useSearchSuggestions(''));
    await act(async () => {
      vi.runAllTimers();
    });
    expect(api.getSearchSuggestions).not.toHaveBeenCalled();
    expect(result.current.suggestions).toEqual(emptySuggestions);
  });

  it('クエリがあれば 300ms debounce 後に fetch する', async () => {
    vi.mocked(api.getSearchSuggestions).mockResolvedValueOnce(mockSuggestions);
    const { result } = renderHook(() => useSearchSuggestions('漫画'));

    expect(api.getSearchSuggestions).not.toHaveBeenCalled();

    await act(async () => {
      vi.runAllTimersAsync();
    });

    expect(api.getSearchSuggestions).toHaveBeenCalledWith('漫画');
    expect(result.current.suggestions).toEqual(mockSuggestions);
  });

  it('300ms 経過前はまだ fetch しない', async () => {
    renderHook(() => useSearchSuggestions('漫画'));
    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(api.getSearchSuggestions).not.toHaveBeenCalled();
  });

  it('クエリが変わるとデバウンスがリセットされる', async () => {
    vi.mocked(api.getSearchSuggestions).mockResolvedValue(mockSuggestions);
    const { rerender } = renderHook(({ q }: { q: string }) => useSearchSuggestions(q), {
      initialProps: { q: '漫' }
    });

    act(() => {
      vi.advanceTimersByTime(200);
    });
    rerender({ q: '漫画' });
    act(() => {
      vi.advanceTimersByTime(200);
    });

    // まだ 300ms 経っていない
    expect(api.getSearchSuggestions).not.toHaveBeenCalled();

    await act(async () => {
      vi.runAllTimersAsync();
    });

    expect(api.getSearchSuggestions).toHaveBeenCalledTimes(1);
    expect(api.getSearchSuggestions).toHaveBeenCalledWith('漫画');
  });

  // Safari は IME 変換確定時に一瞬 value='' の input を挟み、直後に確定文字列で再発火する。
  // 空クエリで即座にクリアすると、その瞬間だけ候補が消えてオーバーレイが再マウントし
  // fade-in アニメが再生される（= サジェストが一瞬消えて見える）
  it('空クエリが一瞬だけ来ても候補を消さない', async () => {
    vi.mocked(api.getSearchSuggestions).mockResolvedValue(mockSuggestions);
    const { result, rerender } = renderHook(({ q }: { q: string }) => useSearchSuggestions(q), {
      initialProps: { q: '総集編' }
    });

    await act(async () => {
      vi.runAllTimersAsync();
    });
    expect(result.current.suggestions.contents).toHaveLength(1);

    rerender({ q: '' });
    act(() => {
      vi.advanceTimersByTime(3);
    });
    expect(result.current.suggestions.contents).toHaveLength(1);

    rerender({ q: '総集編' });
    await act(async () => {
      vi.runAllTimersAsync();
    });
    expect(result.current.suggestions.contents).toHaveLength(1);
  });

  it('クエリが空になると suggestions がリセットされる', async () => {
    vi.mocked(api.getSearchSuggestions).mockResolvedValue(mockSuggestions);
    const { result, rerender } = renderHook(({ q }: { q: string }) => useSearchSuggestions(q), {
      initialProps: { q: '漫画' }
    });

    await act(async () => {
      vi.runAllTimersAsync();
    });
    expect(result.current.suggestions.contents).toHaveLength(1);

    rerender({ q: '' });
    act(() => {
      vi.runAllTimers();
    });

    expect(result.current.suggestions).toEqual(emptySuggestions);
  });
});
