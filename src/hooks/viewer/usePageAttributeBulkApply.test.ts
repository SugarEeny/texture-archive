import { describe, it, expect, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import {
  usePageAttributeBulkApply,
  buildBulkInput,
  CLEAR_TYPE_AND_SPREAD_INPUT,
  type BulkApplyOutcome
} from './usePageAttributeBulkApply';
import type { PageAttributeInput } from '../../types/pageAttribute';

describe('buildBulkInput', () => {
  it('両方 keep なら null（適用するものが無い）', () => {
    expect(buildBulkInput('keep', 'keep')).toBeNull();
  });

  it('type だけ指定すると type キーのみ（doublePage キーは無い）', () => {
    const input = buildBulkInput('FrontCover', 'keep');
    expect(input).toEqual({ type: 'FrontCover' });
    expect(Object.keys(input ?? {})).toEqual(['type']);
  });

  it('type=none は未指定へ戻す null になる', () => {
    expect(buildBulkInput('none', 'keep')).toEqual({ type: null });
  });

  it('spread=auto/single/pair はそれぞれ null/true/false になる', () => {
    expect(buildBulkInput('keep', 'auto')).toEqual({ doublePage: null });
    expect(buildBulkInput('keep', 'single')).toEqual({ doublePage: true });
    expect(buildBulkInput('keep', 'pair')).toEqual({ doublePage: false });
  });
});

describe('CLEAR_TYPE_AND_SPREAD_INPUT', () => {
  it('type と doublePage の 2 キーだけを持つ（章題は含めない）', () => {
    expect(Object.keys(CLEAR_TYPE_AND_SPREAD_INPUT).sort()).toEqual(['doublePage', 'type']);
    expect(CLEAR_TYPE_AND_SPREAD_INPUT).toEqual({ type: null, doublePage: null });
  });
});

describe('usePageAttributeBulkApply', () => {
  it('選択ページ分 save が呼ばれ、input がそのまま渡る', async () => {
    const save = vi.fn().mockResolvedValue(true);
    const { result } = renderHook(() => usePageAttributeBulkApply(save));
    const input: PageAttributeInput = { type: 'Story' };

    await act(async () => {
      await result.current.apply([1, 2, 3], input);
    });

    expect(save).toHaveBeenCalledTimes(3);
    expect(save).toHaveBeenCalledWith(1, input);
    expect(save).toHaveBeenCalledWith(2, input);
    expect(save).toHaveBeenCalledWith(3, input);
  });

  it('進捗が done/total で進み、最後に status が done になる', async () => {
    const save = vi.fn().mockResolvedValue(true);
    const { result } = renderHook(() => usePageAttributeBulkApply(save));

    let applyPromise: Promise<BulkApplyOutcome> = Promise.resolve({ status: 'skipped' });
    act(() => {
      applyPromise = result.current.apply([1, 2, 3], {});
    });
    await act(async () => {
      await applyPromise;
    });

    expect(result.current.progress).toEqual({
      status: 'done',
      done: 3,
      total: 3,
      failedPages: []
    });
  });

  it('false を返したページと throw したページが failedPages に昇順で入る', async () => {
    const save = vi.fn(async (page: number) => {
      if (page === 2) return false;
      if (page === 4) throw new Error('network');
      return true;
    });
    const { result } = renderHook(() => usePageAttributeBulkApply(save));

    await act(async () => {
      await result.current.apply([4, 1, 2, 3], {});
    });

    expect(result.current.progress.failedPages).toEqual([2, 4]);
    expect(result.current.progress.status).toBe('done');
  });

  it('retry は失敗分だけ再送する（成功したページは呼ばれない）', async () => {
    const save = vi.fn(async (page: number) => page !== 2);
    const { result } = renderHook(() => usePageAttributeBulkApply(save));
    const input: PageAttributeInput = { doublePage: true };

    await act(async () => {
      await result.current.apply([1, 2, 3], input);
    });
    expect(result.current.progress.failedPages).toEqual([2]);

    save.mockClear();
    save.mockResolvedValue(true);

    await act(async () => {
      await result.current.retry();
    });

    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(2, input);
    expect(result.current.progress.failedPages).toEqual([]);
    expect(result.current.progress.status).toBe('done');
  });

  it('retry は失敗が無ければ何もしない', async () => {
    const save = vi.fn().mockResolvedValue(true);
    const { result } = renderHook(() => usePageAttributeBulkApply(save));

    await act(async () => {
      await result.current.apply([1, 2], {});
    });
    save.mockClear();

    await act(async () => {
      await result.current.retry();
    });

    expect(save).not.toHaveBeenCalled();
  });

  it('実行中は再入しない（save の呼び出し回数が増えない）', async () => {
    let resolveFirst: (v: boolean) => void = () => {};
    const save = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveFirst = resolve;
        })
    );
    const { result } = renderHook(() => usePageAttributeBulkApply(save));

    let firstApply: Promise<BulkApplyOutcome> = Promise.resolve({ status: 'skipped' });
    act(() => {
      firstApply = result.current.apply([1], {});
    });
    expect(save).toHaveBeenCalledTimes(1);

    let secondApply: Promise<BulkApplyOutcome> = Promise.resolve({ status: 'skipped' });
    act(() => {
      secondApply = result.current.apply([1, 2, 3], {});
    });
    // 再入は弾かれるので save は増えない
    expect(save).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveFirst(true);
      await firstApply;
      // 弾かれた側は「実行されなかった」と分かる形で返る（失敗 0 件と混同すると呼び出し側が
      // 選択解除などの後処理を誤ってしまう）
      await expect(secondApply).resolves.toEqual({ status: 'skipped' });
      await expect(firstApply).resolves.toEqual({ status: 'done', failedPages: [] });
    });
  });

  it('apply は失敗ページを戻り値でも返す（progress.failedPages と一致）', async () => {
    const save = vi.fn(async (page: number) => page !== 2 && page !== 4);
    const { result } = renderHook(() => usePageAttributeBulkApply(save));

    let outcome: BulkApplyOutcome | undefined;
    await act(async () => {
      outcome = await result.current.apply([1, 2, 3, 4], {});
    });

    expect(outcome).toEqual({ status: 'done', failedPages: [2, 4] });
    expect(result.current.progress.failedPages).toEqual([2, 4]);
  });

  it('retry も同じ形で返し、失敗が無ければ skipped', async () => {
    const save = vi.fn(async (page: number) => page !== 2);
    const { result } = renderHook(() => usePageAttributeBulkApply(save));

    await act(async () => {
      await result.current.apply([1, 2, 3], {});
    });
    save.mockResolvedValue(true);

    let retried: BulkApplyOutcome | undefined;
    await act(async () => {
      retried = await result.current.retry();
    });
    expect(retried).toEqual({ status: 'done', failedPages: [] });

    let again: BulkApplyOutcome | undefined;
    await act(async () => {
      again = await result.current.retry();
    });
    expect(again).toEqual({ status: 'skipped' });
  });

  it('reset で idle に戻る', async () => {
    const save = vi.fn().mockResolvedValue(true);
    const { result } = renderHook(() => usePageAttributeBulkApply(save));

    await act(async () => {
      await result.current.apply([1], {});
    });
    expect(result.current.progress.status).toBe('done');

    act(() => result.current.reset());

    expect(result.current.progress).toEqual({
      status: 'idle',
      done: 0,
      total: 0,
      failedPages: []
    });
  });

  it('unmount 後に save が解決しても例外にならない', async () => {
    let resolveSave: (v: boolean) => void = () => {};
    const save = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveSave = resolve;
        })
    );
    const { result, unmount } = renderHook(() => usePageAttributeBulkApply(save));

    let applyPromise: Promise<BulkApplyOutcome> = Promise.resolve({ status: 'skipped' });
    act(() => {
      applyPromise = result.current.apply([1], {});
    });
    unmount();
    resolveSave(true);
    await waitFor(() => applyPromise);
  });
});
