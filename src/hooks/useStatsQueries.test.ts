import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

vi.mock('../services/api', () => ({
  api: {
    getStatsActivity: vi.fn(),
    getStatsTransfer: vi.fn(),
    getStatsLibrary: vi.fn(),
    getStatsHealth: vi.fn(),
    getStatsRankings: vi.fn(),
    getStatsTags: vi.fn(),
    getStatsMoney: vi.fn()
  }
}));

import { api } from '../services/api';
import { StatsForbiddenError } from '../services/api/statsApi';
import {
  useStatsActivity,
  useStatsHealth,
  useStatsLibrary,
  useStatsMoney,
  useStatsRankings,
  useStatsTags,
  useStatsTransfer
} from './useStatsQueries';

const mocks = {
  activity: vi.mocked(api.getStatsActivity),
  transfer: vi.mocked(api.getStatsTransfer),
  library: vi.mocked(api.getStatsLibrary),
  health: vi.mocked(api.getStatsHealth),
  rankings: vi.mocked(api.getStatsRankings),
  tags: vi.mocked(api.getStatsTags),
  money: vi.mocked(api.getStatsMoney)
};

beforeEach(() => {
  for (const mock of Object.values(mocks)) {
    mock.mockReset();
    mock.mockResolvedValue({ scope: 'me' } as never);
  }
});

describe('useStatsQueries（7 本の薄い包み）', () => {
  it('それぞれ対応する api を呼ぶ', async () => {
    const cases = [
      [useStatsActivity, mocks.activity],
      [useStatsTransfer, mocks.transfer],
      [useStatsLibrary, mocks.library],
      [useStatsHealth, mocks.health],
      [useStatsRankings, mocks.rankings],
      [useStatsTags, mocks.tags],
      [useStatsMoney, mocks.money]
    ] as const;

    for (const [hook, mock] of cases) {
      const { result } = renderHook(() => hook());
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(mock).toHaveBeenCalledTimes(1);
      expect(result.current.data).toEqual({ scope: 'me' });
    }
  });

  it('scope / granularity / 期間をそのまま渡す', async () => {
    const { result } = renderHook(() =>
      useStatsActivity({
        scope: 'all',
        from: '2026-08-01T00:00:00.000Z',
        to: '2026-08-14T00:00:00.000Z',
        granularity: 'month'
      })
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mocks.activity).toHaveBeenCalledWith({
      scope: 'all',
      from: '2026-08-01T00:00:00.000Z',
      to: '2026-08-14T00:00:00.000Z',
      granularity: 'month'
    });
  });

  it('全期間（from / to なし）は undefined のまま渡してクエリに載せさせない', async () => {
    // 「全期間」で現在時刻を埋めると要求ごとにサーバーのキャッシュキーが割れる
    const { result } = renderHook(() => useStatsLibrary({ scope: 'me' }));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    const [params] = mocks.library.mock.calls[0];
    expect(params?.from).toBeUndefined();
    expect(params?.to).toBeUndefined();
  });

  it('ランキングは metric / limit も渡す', async () => {
    const { result } = renderHook(() =>
      useStatsRankings({ scope: 'me', metric: 'bytes', limit: 10 })
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mocks.rankings).toHaveBeenCalledWith(
      expect.objectContaining({ metric: 'bytes', limit: 10 })
    );
  });

  it('タグは limit を渡す', async () => {
    const { result } = renderHook(() => useStatsTags({ limit: 5 }));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mocks.tags).toHaveBeenCalledWith(expect.objectContaining({ limit: 5 }));
  });

  it('同じ条件なら再レンダーで取り直さない（毎回新しいオブジェクトで呼ばれても）', async () => {
    // ページは props をインラインの literal で渡す。参照が変わるたびに取り直すと
    // 描画のたびに集計 API を叩く
    const { result, rerender } = renderHook(({ scope }) => useStatsActivity({ scope }), {
      initialProps: { scope: 'me' as const }
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    rerender({ scope: 'me' as const });
    rerender({ scope: 'me' as const });

    expect(mocks.activity).toHaveBeenCalledTimes(1);
  });

  it('scope を切り替えたら取り直す', async () => {
    const { result, rerender } = renderHook(({ scope }) => useStatsActivity({ scope }), {
      initialProps: { scope: 'me' as 'me' | 'all' }
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    rerender({ scope: 'all' });

    await waitFor(() => expect(mocks.activity).toHaveBeenCalledTimes(2));
    expect(mocks.activity).toHaveBeenLastCalledWith(expect.objectContaining({ scope: 'all' }));
  });

  it('支出統計の 403 は forbidden として静かに扱う', async () => {
    // 非 admin は /stats/money が必ず 403。画面はこの節ごと出さない判断をする
    mocks.money.mockRejectedValue(new StatsForbiddenError('この操作には管理者権限が必要です'));

    const { result } = renderHook(() => useStatsMoney());

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.forbidden).toBe(true);
    expect(result.current.error).toBeNull();
    expect(result.current.data).toBeNull();
  });

  it('金額系ランキングの 403 も forbidden として扱う', async () => {
    mocks.rankings.mockRejectedValue(new StatsForbiddenError('金額の統計には管理者権限が必要です'));

    const { result } = renderHook(() => useStatsRankings({ metric: 'price' }));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.forbidden).toBe(true);
    expect(result.current.error).toBeNull();
  });

  it('403 以外の失敗は日本語のエラーとして見せる', async () => {
    mocks.transfer.mockRejectedValue(new Error('通信量の取得に失敗しました'));

    const { result } = renderHook(() => useStatsTransfer());

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBe('通信量の取得に失敗しました');
    expect(result.current.forbidden).toBe(false);
  });

  it('reload で取り直せる', async () => {
    const { result } = renderHook(() => useStatsHealth({ scope: 'all' }));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await result.current.reload();

    await waitFor(() => expect(mocks.health).toHaveBeenCalledTimes(2));
  });
});
