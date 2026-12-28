import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import type { CollectedItem, MatchCandidate } from '../../services/api/inboxApi';
import { makeCollectedResolved } from '../../test-utils/makeCollectedResolved';

vi.mock('../../services/api', () => ({
  api: {
    getCollectedCandidates: vi.fn(),
    attachCollected: vi.fn(),
    getCollected: vi.fn()
  }
}));

import { api } from '../../services/api';
import { useCollectedCandidates } from './useCollectedCandidates';

const mockCandidates = vi.mocked(api.getCollectedCandidates);
const mockAttach = vi.mocked(api.attachCollected);
const mockGetCollected = vi.mocked(api.getCollected);

function item(id: number, linkedContent: CollectedItem['linkedContent'] = null): CollectedItem {
  return makeCollectedResolved({ collected: { id, linkedContent } }).collected;
}

const CANDIDATE: MatchCandidate = {
  contentId: 9,
  title: '似た作品',
  thumbnailUrl: null,
  score: 0.9
};

beforeEach(() => {
  vi.clearAllMocks();
  mockCandidates.mockResolvedValue({ candidates: [CANDIDATE] });
});

describe('useCollectedCandidates', () => {
  it('未紐付けのときだけ候補を引く', async () => {
    const { result } = renderHook(() => useCollectedCandidates(item(1)));
    expect(result.current.isLoading).toBe(true);

    await waitFor(() => expect(result.current.candidates).toEqual([CANDIDATE]));
    expect(mockCandidates).toHaveBeenCalledWith(1);
  });

  it('紐付け済みなら引かない', () => {
    const { result } = renderHook(() =>
      useCollectedCandidates(item(2, { id: 5, title: '既存の作品', deletedAt: null }))
    );
    expect(mockCandidates).not.toHaveBeenCalled();
    expect(result.current.candidates).toEqual([]);
    expect(result.current.isLoading).toBe(false);
  });

  it('adopt は attach → getCollected の順で呼び、取り直した item を返す', async () => {
    mockAttach.mockResolvedValue({ outcome: 'linked' } as never);
    const refreshed = item(1);
    mockGetCollected.mockResolvedValue(refreshed);

    const { result } = renderHook(() => useCollectedCandidates(item(1)));
    await waitFor(() => expect(result.current.candidates).toEqual([CANDIDATE]));

    let returned: CollectedItem | null = null;
    await act(async () => {
      returned = await result.current.adopt(9);
    });

    expect(mockAttach).toHaveBeenCalledWith({
      platform: item(1).platform,
      externalId: item(1).externalId,
      contentId: 9,
      recordPurchase: false
    });
    expect(mockGetCollected).toHaveBeenCalledWith(1);
    expect(returned).toEqual(refreshed);
  });

  it('attach 失敗で error に落ち、null を返す', async () => {
    mockAttach.mockRejectedValue(new Error('409'));
    const { result } = renderHook(() => useCollectedCandidates(item(1)));
    await waitFor(() => expect(result.current.candidates).toEqual([CANDIDATE]));

    let returned: CollectedItem | null = null;
    await act(async () => {
      returned = await result.current.adopt(9);
    });

    expect(returned).toBeNull();
    expect(result.current.error).toBe('409');
    expect(mockGetCollected).not.toHaveBeenCalled();
  });

  it('dismiss で dismissed になる', async () => {
    const { result } = renderHook(() => useCollectedCandidates(item(1)));
    await waitFor(() => expect(result.current.candidates).toEqual([CANDIDATE]));
    expect(result.current.dismissed).toBe(false);

    act(() => result.current.dismiss());
    expect(result.current.dismissed).toBe(true);
  });

  it('選択が変わると dismissed が戻る', async () => {
    const { result, rerender } = renderHook(({ current }) => useCollectedCandidates(current), {
      initialProps: { current: item(1) }
    });
    await waitFor(() => expect(result.current.candidates).toEqual([CANDIDATE]));
    act(() => result.current.dismiss());
    expect(result.current.dismissed).toBe(true);

    rerender({ current: item(2) });
    expect(result.current.dismissed).toBe(false);
  });
});
