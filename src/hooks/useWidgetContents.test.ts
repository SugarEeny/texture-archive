import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { createMockPurchaseContent } from '../test-utils/mockContent';
import type { Content } from '../types/ui';

vi.mock('../services/api', () => ({
  api: {
    getContents: vi.fn()
  }
}));

import { api } from '../services/api';
import type { PaginatedResponse } from '../services/api/types';
import { useWidgetContents, resetWidgetContentsForTest } from './useWidgetContents';

const mockGetContents = vi.mocked(api.getContents);

const page = (items: Content[]): PaginatedResponse<Content> => ({
  items,
  page: 1,
  pageSize: items.length,
  totalCount: items.length,
  totalPages: 1
});

const contentA = createMockPurchaseContent({ id: 1, title: 'A' });
const contentB = createMockPurchaseContent({ id: 2, title: 'B' });

/** jsdom の visibilityState は読み取り専用なので defineProperty で差し替えてイベントを撃つ */
function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  vi.clearAllMocks();
  resetWidgetContentsForTest();
  setVisibility('visible');
  mockGetContents.mockResolvedValue(page([contentA]));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useWidgetContents: 取得', () => {
  it('クエリの絞り込みと並び替えを api.getContents へ渡す', async () => {
    const { result } = renderHook(() =>
      useWidgetContents({ query: 'ct=manga&sort=accessedAt:desc', limit: 7 })
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(mockGetContents).toHaveBeenCalledTimes(1);
    const params = mockGetContents.mock.calls[0][0];
    expect(params?.pageSize).toBe(7);
    expect(params?.filters?.contentTypes).toEqual(['manga']);
    expect(params?.sort).toEqual([{ field: 'accessedAt', order: 'desc' }]);
    expect(result.current.contents).toEqual([contentA]);
    expect(result.current.error).toBeNull();
  });

  it('日付プリセットの印を今日基準の日付へ直して渡す', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 24, 12));
    try {
      const { result } = renderHook(() =>
        useWidgetContents({ query: 'pdpreset=last7d&rdpreset=lastMonth', limit: 5 })
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      const filters = mockGetContents.mock.calls[0][0]?.filters;
      expect(filters?.purchaseDateFrom).toBe('2026-11-18');
      expect(filters?.purchaseDateTo).toBe('2026-11-24');
      expect(filters?.releaseDateFrom).toBe('2026-10-01');
      expect(filters?.releaseDateTo).toBe('2026-10-31');
    } finally {
      vi.useRealTimers();
    }
  });

  it('同一クエリのウィジェットを同時にマウントしても API 呼び出しは1回', async () => {
    const first = renderHook(() => useWidgetContents({ query: 'ct=manga', limit: 5 }));
    const second = renderHook(() => useWidgetContents({ query: 'ct=manga', limit: 5 }));

    await waitFor(() => expect(first.result.current.isLoading).toBe(false));
    await waitFor(() => expect(second.result.current.isLoading).toBe(false));

    expect(mockGetContents).toHaveBeenCalledTimes(1);
    expect(second.result.current.contents).toEqual([contentA]);
  });

  it('TTL 内の再マウントでは追加の API 呼び出しをしない', async () => {
    const first = renderHook(() => useWidgetContents({ query: 'ct=manga', limit: 5 }));
    await waitFor(() => expect(first.result.current.isLoading).toBe(false));
    first.unmount();

    const second = renderHook(() => useWidgetContents({ query: 'ct=manga', limit: 5 }));
    await waitFor(() => expect(second.result.current.contents).toEqual([contentA]));
    expect(mockGetContents).toHaveBeenCalledTimes(1);
  });

  it('クエリが違えば別リクエストになる', async () => {
    const first = renderHook(() => useWidgetContents({ query: 'ct=manga', limit: 5 }));
    const second = renderHook(() => useWidgetContents({ query: 'ct=video', limit: 5 }));

    await waitFor(() => expect(first.result.current.isLoading).toBe(false));
    await waitFor(() => expect(second.result.current.isLoading).toBe(false));

    expect(mockGetContents).toHaveBeenCalledTimes(2);
  });

  it('取得に失敗すると error が入り isLoading が下りる', async () => {
    mockGetContents.mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useWidgetContents({ query: '', limit: 5 }));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBe('作品の取得に失敗しました');
    expect(result.current.contents).toEqual([]);
  });

  it('enabled: false の間はフェッチしない', () => {
    const { result } = renderHook(() =>
      useWidgetContents({ query: 'ct=manga', limit: 5, enabled: false })
    );
    expect(mockGetContents).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
  });
});

describe('useWidgetContents: 自動更新', () => {
  // 偽タイマー下では RTL の waitFor がタイマーを進めないため、
  // 初回取得の解決は advanceTimersByTimeAsync(0)（= マイクロタスクの flush）で待つ
  const flush = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));

  it('refreshSec 指定時、可視なら間隔ごとに再取得する', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() =>
      useWidgetContents({ query: 'ct=manga', limit: 5, refreshSec: 30 })
    );
    await flush();
    expect(result.current.isLoading).toBe(false);
    expect(mockGetContents).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(mockGetContents).toHaveBeenCalledTimes(2);
  });

  it('タブが背面に回ると自動更新が止まり、復帰で再検証する', async () => {
    vi.useFakeTimers();
    renderHook(() => useWidgetContents({ query: 'ct=manga', limit: 5, refreshSec: 30 }));
    await flush();
    expect(mockGetContents).toHaveBeenCalledTimes(1);

    act(() => setVisibility('hidden'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });
    // 背面の間は1回も走らない（フォトフレーム端末を一晩中回さないための必須要件）
    expect(mockGetContents).toHaveBeenCalledTimes(1);

    await act(async () => {
      setVisibility('visible');
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(mockGetContents).toHaveBeenCalledTimes(2);
  });

  it('refreshSec 未指定なら自動更新しない', async () => {
    vi.useFakeTimers();
    renderHook(() => useWidgetContents({ query: 'ct=manga', limit: 5 }));
    await flush();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(600_000);
    });
    expect(mockGetContents).toHaveBeenCalledTimes(1);
  });

  it('再取得中も直前の内容を表示し続ける', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() =>
      useWidgetContents({ query: 'ct=manga', limit: 5, refreshSec: 30 })
    );
    await flush();
    expect(result.current.contents).toEqual([contentA]);

    // 2回目は解決させずに保留させ、その間の見え方を確認する
    let resolveSecond: (value: PaginatedResponse<Content>) => void = () => {};
    mockGetContents.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSecond = resolve;
      })
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(result.current.contents).toEqual([contentA]);
    expect(result.current.isLoading).toBe(false);

    await act(async () => {
      resolveSecond(page([contentB]));
    });
    expect(result.current.contents).toEqual([contentB]);
  });
});
