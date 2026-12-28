import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useDiffGroups } from './useDiffGroups';
import { ApiError } from '../../services/apiFetch';
import type { DiffGroupsResponse, DiffGroupsRecomputeResponse } from '../../types/diffGroups';

const mockGet = vi.fn();
const mockUpdate = vi.fn();
const mockRecompute = vi.fn();
const mockTake = vi.fn();

vi.mock('../../services/api', () => ({
  api: {
    getDiffGroups: (...args: unknown[]) => mockGet(...args),
    updateDiffGroups: (...args: unknown[]) => mockUpdate(...args),
    recomputeDiffGroups: (...args: unknown[]) => mockRecompute(...args)
  }
}));
vi.mock('../../utils/viewerPrefetch', () => ({
  takeDiffGroups: (...args: unknown[]) => mockTake(...args)
}));

function response(over: Partial<DiffGroupsResponse> = {}): DiffGroupsResponse {
  return {
    rootContentId: 1,
    status: 'computed',
    version: 1,
    computedAt: '2026-09-22T00:00:00.000Z',
    edited: false,
    memberContentIds: [1, 2],
    groups: [
      {
        groupNo: 0,
        pages: [
          { contentId: 1, page: 3 },
          { contentId: 2, page: 1 }
        ]
      }
    ],
    ...over
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockTake.mockReturnValue(null);
});

describe('useDiffGroups', () => {
  it('マウント時に取得して groups / memberContentIds が入る', async () => {
    mockGet.mockResolvedValue(response());

    const { result } = renderHook(() => useDiffGroups(1));

    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.groups).toEqual(response().groups);
    expect(result.current.memberContentIds).toEqual([1, 2]);
    expect(result.current.status).toBe('computed');
    expect(result.current.edited).toBe(false);
    expect(mockGet).toHaveBeenCalledWith(1);
  });

  it('先行フェッチ済みの Promise があればそれを使い、API を呼び直さない', async () => {
    mockTake.mockReturnValue(Promise.resolve(response()));

    const { result } = renderHook(() => useDiffGroups(1));

    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('取得に失敗しても loaded は true になり、groups は空のまま', async () => {
    mockGet.mockRejectedValue(new Error('network'));

    const { result } = renderHook(() => useDiffGroups(1));

    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.groups).toEqual([]);
    expect(result.current.memberContentIds).toEqual([]);
    expect(result.current.status).toBeNull();
    expect(result.current.data).toBeNull();
  });

  // バリアント / 読了後の遷移では画面を作り直さずに作品 id だけ変わるため、
  // 前の作品のグループを新しい作品の表示に混ぜない（usePageAttributes と同じ理由）
  it('作品が切り替わっている間は前作品の groups を返さない', async () => {
    let resolveSecond: (v: DiffGroupsResponse) => void = () => {};
    mockGet.mockImplementation((id: number) =>
      id === 1
        ? Promise.resolve(response())
        : new Promise<DiffGroupsResponse>((r) => (resolveSecond = r))
    );

    const { result, rerender } = renderHook(({ id }) => useDiffGroups(id), {
      initialProps: { id: 1 }
    });
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.groups.length).toBe(1);

    rerender({ id: 2 });
    expect(result.current.loaded).toBe(false);
    expect(result.current.groups).toEqual([]);

    await act(async () => {
      resolveSecond(response({ rootContentId: 2, memberContentIds: [2], groups: [] }));
    });
    expect(result.current.loaded).toBe(true);
    expect(result.current.groups).toEqual([]);
    expect(result.current.memberContentIds).toEqual([2]);
  });

  describe('edit', () => {
    it('成功すると応答で data が丸ごと置換され true を返す', async () => {
      mockGet.mockResolvedValue(response({ edited: false }));
      const updated = response({ edited: true, groups: [] });
      mockUpdate.mockResolvedValue(updated);

      const { result } = renderHook(() => useDiffGroups(1));
      await waitFor(() => expect(result.current.loaded).toBe(true));

      let ok: boolean | undefined;
      await act(async () => {
        ok = await result.current.edit('remove', [{ contentId: 1, page: 3 }]);
      });
      expect(ok).toBe(true);
      expect(mockUpdate).toHaveBeenCalledWith(1, {
        op: 'remove',
        pages: [{ contentId: 1, page: 3 }]
      });
      expect(result.current.edited).toBe(true);
      expect(result.current.groups).toEqual([]);
    });

    it('失敗すると false を返し、data を変えない（楽観更新はしない）', async () => {
      const initial = response();
      mockGet.mockResolvedValue(initial);
      mockUpdate.mockRejectedValue(new Error('400'));

      const { result } = renderHook(() => useDiffGroups(1));
      await waitFor(() => expect(result.current.loaded).toBe(true));

      let ok: boolean | undefined;
      await act(async () => {
        ok = await result.current.edit('merge', [{ contentId: 1, page: 3 }]);
      });
      expect(ok).toBe(false);
      expect(result.current.groups).toEqual(initial.groups);
    });
  });

  describe('recompute', () => {
    const recomputeResponse: DiffGroupsRecomputeResponse = {
      ...response(),
      truncated: false,
      pageCount: 40,
      candidatePairs: 12,
      decodedPages: 8
    };

    it('成功すると data を置換し、truncated / pageCount を返す', async () => {
      mockGet.mockResolvedValue(response());
      mockRecompute.mockResolvedValue(recomputeResponse);

      const { result } = renderHook(() => useDiffGroups(1));
      await waitFor(() => expect(result.current.loaded).toBe(true));

      let outcome: Awaited<ReturnType<typeof result.current.recompute>> | undefined;
      await act(async () => {
        outcome = await result.current.recompute();
      });
      expect(outcome).toEqual({ ok: true, truncated: false, pageCount: 40 });
      expect(mockRecompute).toHaveBeenCalledWith(1, undefined);
      expect(result.current.status).toBe(recomputeResponse.status);
    });

    it('409（手直し済みで discardEdits 無し）は conflict を返す', async () => {
      mockGet.mockResolvedValue(response());
      mockRecompute.mockRejectedValue(new ApiError(409, '手動修正済みです'));

      const { result } = renderHook(() => useDiffGroups(1));
      await waitFor(() => expect(result.current.loaded).toBe(true));

      let outcome: Awaited<ReturnType<typeof result.current.recompute>> | undefined;
      await act(async () => {
        outcome = await result.current.recompute();
      });
      expect(outcome).toEqual({ ok: false, reason: 'conflict' });
    });

    it('409 以外の失敗は error を返し、discardEdits を送る', async () => {
      mockGet.mockResolvedValue(response());
      mockRecompute.mockRejectedValue(new ApiError(500, 'サーバエラー'));

      const { result } = renderHook(() => useDiffGroups(1));
      await waitFor(() => expect(result.current.loaded).toBe(true));

      let outcome: Awaited<ReturnType<typeof result.current.recompute>> | undefined;
      await act(async () => {
        outcome = await result.current.recompute(true);
      });
      expect(outcome).toEqual({ ok: false, reason: 'error' });
      expect(mockRecompute).toHaveBeenCalledWith(1, { discardEdits: true });
    });
  });

  describe('reload', () => {
    it('再取得して data を置き換える', async () => {
      mockGet.mockResolvedValueOnce(response({ edited: false }));
      const { result } = renderHook(() => useDiffGroups(1));
      await waitFor(() => expect(result.current.loaded).toBe(true));

      mockGet.mockResolvedValueOnce(response({ edited: true }));
      await act(async () => {
        await result.current.reload();
      });
      expect(result.current.edited).toBe(true);
      expect(mockGet).toHaveBeenCalledTimes(2);
    });
  });
});
