import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

vi.mock('../../services/api/inboxApplyApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/api/inboxApplyApi')>();
  return { ...actual, inboxApplyApi: { getApplyPlan: vi.fn() } };
});

import { inboxApplyApi, ALL_FIELDS } from '../../services/api/inboxApplyApi';
import { useApplyPlan, PLAN_PAGE_SIZE, DEFAULT_APPLY_OPTIONS } from './useApplyPlan';

const mockPlan = vi.mocked(inboxApplyApi.getApplyPlan);

function rows(from: number, count: number) {
  return Array.from({ length: count }, (_, i) => ({
    collectedId: from + i,
    contentId: (from + i) * 10,
    collectedTitle: `採録${from + i}`,
    contentTitle: `作品${from + i}`,
    changes: [],
    notes: [],
    skipped: null
  }));
}

beforeEach(() => {
  mockPlan.mockReset();
  mockPlan.mockResolvedValue({ total: 1, offset: 0, rows: rows(1, 1) });
});

describe('useApplyPlan', () => {
  it('先頭 1 ページだけ読む（計画の作成は実行と同じコストなので全件は取らない）', async () => {
    const { result } = renderHook(() => useApplyPlan({}, DEFAULT_APPLY_OPTIONS));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(mockPlan).toHaveBeenCalledWith(
      expect.objectContaining({ offset: 0, limit: PLAN_PAGE_SIZE })
    );
    expect(result.current.hasMore).toBe(false);
  });

  it('続きを読むと明細が積み上がる', async () => {
    mockPlan.mockResolvedValueOnce({
      total: PLAN_PAGE_SIZE + 1,
      offset: 0,
      rows: rows(1, PLAN_PAGE_SIZE)
    });
    mockPlan.mockResolvedValueOnce({
      total: PLAN_PAGE_SIZE + 1,
      offset: PLAN_PAGE_SIZE,
      rows: rows(PLAN_PAGE_SIZE + 1, 1)
    });

    const { result } = renderHook(() => useApplyPlan({}, DEFAULT_APPLY_OPTIONS));
    await waitFor(() => expect(result.current.hasMore).toBe(true));

    await act(async () => {
      await result.current.loadMore();
    });

    expect(mockPlan).toHaveBeenLastCalledWith(expect.objectContaining({ offset: PLAN_PAGE_SIZE }));
    expect(result.current.rows).toHaveLength(PLAN_PAGE_SIZE + 1);
    expect(result.current.hasMore).toBe(false);
  });

  // 条件を変えたら積み上げた明細は捨てる（古い条件の行が混ざると内訳が嘘になる）
  it('項目を変えると先頭から取り直す', async () => {
    const { rerender, result } = renderHook(({ options }) => useApplyPlan({}, options), {
      initialProps: { options: DEFAULT_APPLY_OPTIONS }
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    rerender({ options: { fields: { ...ALL_FIELDS, tags: false }, overwrite: false } });

    await waitFor(() => expect(mockPlan).toHaveBeenCalledTimes(2));
    expect(mockPlan).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 0 }));
  });

  it('失敗したら文言を返し、読み込み中を解く', async () => {
    mockPlan.mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useApplyPlan({}, DEFAULT_APPLY_OPTIONS));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBe('boom');
  });
});
