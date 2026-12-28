import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('../../services/api', () => ({
  api: { getCarryoverCandidates: vi.fn() }
}));

import { api, type CarryoverCandidate } from '../../services/api';
import { useCarryoverCandidates } from './useCarryoverCandidates';

const mockGet = vi.mocked(api.getCarryoverCandidates);

function candidate(contentId: number, title: string): CarryoverCandidate {
  return {
    contentId,
    title,
    thumbnailUrl: null,
    score: 1,
    values: {
      creators: [],
      tags: [],
      seriesName: null,
      publisher: null,
      author: null,
      contentTypeId: 'manga',
      maturityRatingId: null,
      platform: null
    }
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  mockGet.mockReset();
  mockGet.mockResolvedValue({ candidates: [] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useCarryoverCandidates', () => {
  it('タイトルが1文字以下なら問い合わせない', async () => {
    const { rerender } = renderHook(({ title }) => useCarryoverCandidates(title), {
      initialProps: { title: '' }
    });

    rerender({ title: 'あ' });
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    expect(mockGet).not.toHaveBeenCalled();
  });

  it('連続入力ではデバウンス後に最後の1回だけ問い合わせる', async () => {
    const { rerender } = renderHook(({ title }) => useCarryoverCandidates(title), {
      initialProps: { title: '' }
    });

    rerender({ title: 'ダン' });
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(mockGet).not.toHaveBeenCalled();

    rerender({ title: 'ダンジョン飯 5巻' });
    await act(async () => {
      vi.advanceTimersByTime(300);
    });

    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(mockGet.mock.calls[0][0]).toBe('ダンジョン飯 5巻');
  });

  it('古い応答が新しい応答を上書きしない', async () => {
    const first = { candidates: [candidate(1, '古い')] };
    const second = { candidates: [candidate(2, '新しい')] };
    let resolveFirst!: (v: typeof first) => void;
    mockGet.mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)));
    mockGet.mockResolvedValueOnce(second);

    const { result, rerender } = renderHook(({ title }) => useCarryoverCandidates(title), {
      initialProps: { title: '' }
    });

    rerender({ title: 'あいう' });
    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    rerender({ title: 'あいうえ' });
    await act(async () => {
      vi.advanceTimersByTime(300);
    });

    // 2本目が先に解決したあとで1本目が返ってくる
    await act(async () => {
      resolveFirst(first);
    });

    expect(result.current.candidates).toHaveLength(1);
    expect(result.current.candidates[0].title).toBe('新しい');
  });

  it('dismiss すると消え、タイトルを打ち直すとまた出る', async () => {
    mockGet.mockResolvedValue({ candidates: [candidate(1, 'ダンジョン飯 4巻')] });

    const { result, rerender } = renderHook(({ title }) => useCarryoverCandidates(title), {
      initialProps: { title: '' }
    });

    rerender({ title: 'ダンジョン飯 5巻' });
    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    expect(result.current.candidates).toHaveLength(1);

    await act(async () => {
      result.current.dismiss();
    });
    expect(result.current.candidates).toHaveLength(0);

    rerender({ title: 'ダンジョン飯 6巻' });
    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    expect(result.current.candidates).toHaveLength(1);
  });

  it('取得に失敗しても候補0件へ縮退する', async () => {
    mockGet.mockRejectedValue(new Error('boom'));

    const { result, rerender } = renderHook(({ title }) => useCarryoverCandidates(title), {
      initialProps: { title: '' }
    });

    rerender({ title: 'あいう' });
    await act(async () => {
      vi.advanceTimersByTime(300);
    });

    expect(result.current.candidates).toEqual([]);
  });
});
