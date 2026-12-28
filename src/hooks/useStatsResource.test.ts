import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { StatsForbiddenError } from '../services/api/statsApi';
import { useStatsResource } from './useStatsResource';

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useStatsResource', () => {
  it('マウント時に取得して data に入れる', async () => {
    const fetcher = vi.fn().mockResolvedValue({ scope: 'me' });

    const { result } = renderHook(() => useStatsResource(fetcher, '取得に失敗しました'));

    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.data).toEqual({ scope: 'me' });
    expect(result.current.error).toBeNull();
    expect(result.current.forbidden).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('失敗したらサーバー由来のメッセージを保持する', async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error('from は to より前である必要があります'));

    const { result } = renderHook(() => useStatsResource(fetcher, '取得に失敗しました'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBe('from は to より前である必要があります');
    expect(result.current.data).toBeNull();
  });

  it('通信失敗（fetch の TypeError）は日本語のフォールバックに差し替える', async () => {
    // fetch はネットワーク断で英語の TypeError('Failed to fetch') を投げる。
    // そのまま出すと UI に英語が混ざるので、この経路だけは自前の文言を使う
    const fetcher = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));

    const { result } = renderHook(() => useStatsResource(fetcher, '取得に失敗しました'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBe('取得に失敗しました');
  });

  it('Error 以外が投げられてもフォールバックを出す', async () => {
    const fetcher = vi.fn().mockRejectedValue('boom');

    const { result } = renderHook(() => useStatsResource(fetcher, '取得に失敗しました'));

    await waitFor(() => expect(result.current.error).toBe('取得に失敗しました'));
  });

  it('403 は error にせず forbidden を立てる', async () => {
    // 非 admin にとって 403 は正常な応答。エラーにすると画面にエラーが出続ける
    const fetcher = vi.fn().mockRejectedValue(new StatsForbiddenError('管理者権限が必要です'));

    const { result } = renderHook(() => useStatsResource(fetcher, '取得に失敗しました'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.forbidden).toBe(true);
    expect(result.current.error).toBeNull();
    expect(result.current.data).toBeNull();
  });

  it('403 のあとに別の失敗が来たら forbidden を下ろしてエラーを見せる', async () => {
    // forbidden と error は排他。403 を引きずると本当の障害が画面に出なくなる
    const fetcher = vi.fn().mockRejectedValue(new StatsForbiddenError('管理者権限が必要です'));
    const { result } = renderHook(() => useStatsResource(fetcher, '取得に失敗しました'));
    await waitFor(() => expect(result.current.forbidden).toBe(true));

    fetcher.mockRejectedValue(new Error('サーバーが落ちています'));
    await act(async () => {
      await result.current.reload();
    });

    expect(result.current.forbidden).toBe(false);
    expect(result.current.error).toBe('サーバーが落ちています');
  });

  it('reload で取り直し、成功したらエラーが消える', async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error('一時的な失敗'));
    const { result } = renderHook(() => useStatsResource(fetcher, '取得に失敗しました'));
    await waitFor(() => expect(result.current.error).toBe('一時的な失敗'));

    fetcher.mockResolvedValue({ scope: 'all' });
    await act(async () => {
      await result.current.reload();
    });

    expect(result.current.error).toBeNull();
    expect(result.current.data).toEqual({ scope: 'all' });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('fetcher が差し替わったら取り直す（scope / 期間の切り替え）', async () => {
    const first = vi.fn().mockResolvedValue('me');
    const second = vi.fn().mockResolvedValue('all');
    const { result, rerender } = renderHook(({ f }) => useStatsResource(f, 'x'), {
      initialProps: { f: first }
    });
    await waitFor(() => expect(result.current.data).toBe('me'));

    rerender({ f: second });

    await waitFor(() => expect(result.current.data).toBe('all'));
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('同じ fetcher のまま再レンダーしても取り直さない', async () => {
    const fetcher = vi.fn().mockResolvedValue('me');
    const { result, rerender } = renderHook(({ f }) => useStatsResource(f, 'x'), {
      initialProps: { f: fetcher }
    });
    await waitFor(() => expect(result.current.data).toBe('me'));

    rerender({ f: fetcher });
    rerender({ f: fetcher });

    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('先に投げた要求の応答が後から来ても捨てる', async () => {
    // 期間を素早く切り替えると応答が前後する。古い応答で上書きすると
    // 「選んでいる期間と違うグラフ」が出たまま固まる
    const slow = deferred<string>();
    const fast = deferred<string>();
    const { result, rerender } = renderHook(({ f }) => useStatsResource(f, 'x'), {
      initialProps: { f: () => slow.promise }
    });

    rerender({ f: () => fast.promise });
    await act(async () => {
      fast.resolve('new');
    });
    await act(async () => {
      slow.resolve('old');
    });

    expect(result.current.data).toBe('new');
    expect(result.current.isLoading).toBe(false);
  });
});
