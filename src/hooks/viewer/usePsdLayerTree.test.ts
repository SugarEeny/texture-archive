import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePsdLayerTree } from './usePsdLayerTree';
import { api } from '../../services/api';
import type { PsdPageLayersResponse } from '../../types/psdLayers';

vi.mock('../../services/api', () => ({
  api: { getPsdLayers: vi.fn() }
}));

function makeTree(stamp: string): PsdPageLayersResponse {
  return { stamp, nodeCount: 0, thumbs: { columns: 1 }, layers: [] };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('usePsdLayerTree', () => {
  it('enabled が false なら取得しない', async () => {
    const { result } = renderHook(() => usePsdLayerTree(1, 5, false));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });

    expect(api.getPsdLayers).not.toHaveBeenCalled();
    expect(result.current.status).toBe('idle');
    expect(result.current.tree).toBeNull();
  });

  it('対象ページに 400ms 留まってから取得する', async () => {
    vi.mocked(api.getPsdLayers).mockResolvedValue(makeTree('Z'));
    renderHook(() => usePsdLayerTree(1, 5, true));

    act(() => {
      vi.advanceTimersByTime(399);
    });
    expect(api.getPsdLayers).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(api.getPsdLayers).toHaveBeenCalledTimes(1);
    expect(api.getPsdLayers).toHaveBeenCalledWith(1, 5, expect.any(AbortSignal));
  });

  it('ページが変わったら進行中の要求を中断する', async () => {
    const signals: AbortSignal[] = [];
    vi.mocked(api.getPsdLayers).mockImplementation((_id, _n, signal) => {
      if (signal) signals.push(signal);
      return new Promise<PsdPageLayersResponse>(() => {}); // 解決させない（中断だけ確かめる）
    });

    const { rerender } = renderHook(
      ({ page }: { page: number }) => usePsdLayerTree(1, page, true),
      {
        initialProps: { page: 5 }
      }
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(signals[0]?.aborted).toBe(false);

    rerender({ page: 6 });
    expect(signals[0]?.aborted).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(api.getPsdLayers).toHaveBeenCalledTimes(2);
    expect(signals[1]?.aborted).toBe(false);
  });

  it('鍵が違う結果は返さない（古い要求の応答を無視する）', async () => {
    let resolve1: (v: PsdPageLayersResponse) => void = () => {};
    let resolve2: (v: PsdPageLayersResponse) => void = () => {};
    vi.mocked(api.getPsdLayers)
      .mockImplementationOnce(() => new Promise((res) => (resolve1 = res)))
      .mockImplementationOnce(() => new Promise((res) => (resolve2 = res)));

    const { result, rerender } = renderHook(
      ({ page }: { page: number }) => usePsdLayerTree(1, page, true),
      { initialProps: { page: 5 } }
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    rerender({ page: 6 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(api.getPsdLayers).toHaveBeenCalledTimes(2);

    // 古い要求（page=5 分）が後から解決しても無視される
    await act(async () => {
      resolve1(makeTree('page5'));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.tree).toBeNull();
    expect(result.current.status).toBe('loading');

    // 新しい要求（page=6 分）の解決だけが反映される
    await act(async () => {
      resolve2(makeTree('page6'));
      await Promise.resolve();
    });
    expect(result.current.tree).toEqual(makeTree('page6'));
    expect(result.current.status).toBe('ready');
  });

  it('閉じても（enabled が false でも）取得済みの木は残る', async () => {
    const tree = makeTree('X');
    vi.mocked(api.getPsdLayers).mockResolvedValue(tree);
    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) => usePsdLayerTree(1, 5, enabled),
      { initialProps: { enabled: true } }
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(result.current.status).toBe('ready');
    expect(result.current.tree).toEqual(tree);

    rerender({ enabled: false });
    expect(result.current.status).toBe('ready');
    expect(result.current.tree).toEqual(tree);
    // 閉じて（再度 open していないので）再取得は起きない
    expect(api.getPsdLayers).toHaveBeenCalledTimes(1);
  });

  it('retry() はデバウンスを待たず即座に取り直す', async () => {
    vi.mocked(api.getPsdLayers).mockRejectedValueOnce(new Error('形式エラー'));
    const { result } = renderHook(() => usePsdLayerTree(1, 5, true));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(result.current.status).toBe('error');
    expect(result.current.error).toBe('形式エラー');

    const tree = makeTree('Y');
    vi.mocked(api.getPsdLayers).mockResolvedValueOnce(tree);
    await act(async () => {
      result.current.retry();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(api.getPsdLayers).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe('ready');
    expect(result.current.tree).toEqual(tree);
  });
});
