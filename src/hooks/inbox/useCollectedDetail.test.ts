import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import type { CollectedItem, CollectedResolved } from '../../services/api/inboxApi';
import { makeCollectedResolved } from '../../test-utils/makeCollectedResolved';
import {
  clearCollectedResolved,
  invalidateCollectedResolved,
  resetCollectedResolvedForTest
} from '../../utils/collected/collectedResolvedCache';

vi.mock('../../services/api', () => ({ api: { getCollectedResolved: vi.fn() } }));

import { api } from '../../services/api';
import { useCollectedDetail } from './useCollectedDetail';

const mockResolved = vi.mocked(api.getCollectedResolved);

function item(id: number): CollectedItem {
  return makeCollectedResolved({ collected: { id } }).collected;
}

function resolvedOf(id: number): CollectedResolved {
  return makeCollectedResolved({ collected: { id } });
}

beforeEach(() => {
  vi.clearAllMocks();
  resetCollectedResolvedForTest();
});

describe('useCollectedDetail', () => {
  it('選択（item）が変わると resolved を引く', async () => {
    mockResolved.mockResolvedValue(resolvedOf(1));
    const { result } = renderHook(() => useCollectedDetail(item(1)));

    expect(result.current.isLoading).toBe(true);
    expect(result.current.resolved).toBeNull();

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.resolved).toEqual(resolvedOf(1));
    expect(result.current.error).toBeNull();
  });

  it('item が null なら何もしない', () => {
    const { result } = renderHook(() => useCollectedDetail(null));
    expect(result.current.isLoading).toBe(false);
    expect(result.current.resolved).toBeNull();
    expect(mockResolved).not.toHaveBeenCalled();
  });

  it('同じ id を続けて選んでも fetch は1回（dedup）', async () => {
    mockResolved.mockResolvedValue(resolvedOf(1));
    const { result, rerender } = renderHook(({ current }) => useCollectedDetail(current), {
      initialProps: { current: item(1) }
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    rerender({ current: item(1) });
    await waitFor(() => expect(result.current.resolved).toEqual(resolvedOf(1)));
    expect(mockResolved).toHaveBeenCalledTimes(1);
  });

  it('失敗しても error に落ちて resolved は null', async () => {
    mockResolved.mockRejectedValue(new Error('取得失敗'));
    const { result } = renderHook(() => useCollectedDetail(item(1)));

    await waitFor(() => expect(result.current.error).toBe('取得失敗'));
    expect(result.current.resolved).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  it('選択を素早く切り替えても最後の id の結果だけが残る', async () => {
    let resolveFirst: (value: CollectedResolved) => void = () => {};
    mockResolved.mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)));
    mockResolved.mockResolvedValueOnce(resolvedOf(2));

    const { result, rerender } = renderHook(({ current }) => useCollectedDetail(current), {
      initialProps: { current: item(1) }
    });
    rerender({ current: item(2) });
    await waitFor(() => expect(result.current.resolved).toEqual(resolvedOf(2)));

    // 選択1（旧）の応答が遅れて届いても、選択2（現在）の結果を上書きしない
    resolveFirst(resolvedOf(1));
    await new Promise((r) => setTimeout(r, 0));
    expect(result.current.resolved).toEqual(resolvedOf(2));
  });

  it('invalidateCollectedResolved 後に選び直すと取り直す', async () => {
    mockResolved.mockResolvedValueOnce(resolvedOf(1));
    const { result, rerender } = renderHook(({ current }) => useCollectedDetail(current), {
      initialProps: { current: item(1) as CollectedItem | null }
    });
    await waitFor(() => expect(result.current.resolved).toEqual(resolvedOf(1)));

    invalidateCollectedResolved(1);
    // 別の採録を選んでから同じ id へ戻る（右パネルで採用した直後に想定する導線）
    mockResolved.mockResolvedValueOnce(resolvedOf(2));
    rerender({ current: item(2) });
    await waitFor(() => expect(result.current.resolved).toEqual(resolvedOf(2)));

    mockResolved.mockResolvedValueOnce(resolvedOf(1));
    rerender({ current: item(1) });

    // 呼び出し回数でなく結果を待つ（回数が 3 になった瞬間はまだ解決前で、resolved が null のことがある）
    await waitFor(() => expect(result.current.resolved).toEqual(resolvedOf(1)));
    expect(mockResolved).toHaveBeenCalledTimes(3);
  });

  describe('rev による取り直し', () => {
    const setup = () =>
      renderHook(({ rev }) => useCollectedDetail(item(1), rev), { initialProps: { rev: 0 } });

    it('rev を進めると（キャッシュを捨てていれば）取り直す', async () => {
      mockResolved.mockResolvedValueOnce(resolvedOf(1));
      const { result, rerender } = setup();
      await waitFor(() => expect(result.current.resolved).toEqual(resolvedOf(1)));

      const next = makeCollectedResolved({ collected: { id: 1 }, articleBody: '新しい本文' });
      mockResolved.mockResolvedValueOnce(next);
      clearCollectedResolved();
      rerender({ rev: 1 });
      await waitFor(() => expect(result.current.resolved).toBe(next));
      expect(mockResolved).toHaveBeenCalledTimes(2);
    });

    it('取り直している間は前の値を出し続け isLoading を立てない', async () => {
      mockResolved.mockResolvedValueOnce(resolvedOf(1));
      const { result, rerender } = setup();
      await waitFor(() => expect(result.current.resolved).toEqual(resolvedOf(1)));

      let resolveNext: (v: CollectedResolved) => void = () => {};
      mockResolved.mockImplementationOnce(() => new Promise((r) => (resolveNext = r)));
      clearCollectedResolved();
      rerender({ rev: 1 });

      expect(mockResolved).toHaveBeenCalledTimes(2);
      expect(result.current.resolved).toEqual(resolvedOf(1));
      expect(result.current.isLoading).toBe(false);

      const next = makeCollectedResolved({ collected: { id: 1 }, articleBody: '新しい本文' });
      resolveNext(next);
      await waitFor(() => expect(result.current.resolved).toBe(next));
    });

    it('取り直しに失敗しても前の値を保ち、エラーにならない', async () => {
      mockResolved.mockResolvedValueOnce(resolvedOf(1));
      const { result, rerender } = setup();
      await waitFor(() => expect(result.current.resolved).toEqual(resolvedOf(1)));

      mockResolved.mockRejectedValueOnce(new Error('取り直し失敗'));
      clearCollectedResolved();
      rerender({ rev: 1 });
      await waitFor(() => expect(mockResolved).toHaveBeenCalledTimes(2));
      await new Promise((r) => setTimeout(r, 0));

      expect(result.current.resolved).toEqual(resolvedOf(1));
      expect(result.current.error).toBeNull();
      expect(result.current.isLoading).toBe(false);
    });

    it('id が変わったときは rev に関係なく従来どおり読み込み中になる', async () => {
      mockResolved.mockResolvedValueOnce(resolvedOf(1));
      const { result, rerender } = renderHook(({ current }) => useCollectedDetail(current, 3), {
        initialProps: { current: item(1) }
      });
      await waitFor(() => expect(result.current.resolved).toEqual(resolvedOf(1)));

      mockResolved.mockImplementationOnce(() => new Promise(() => {}));
      rerender({ current: item(2) });
      expect(result.current.resolved).toBeNull();
      expect(result.current.isLoading).toBe(true);
    });
  });
});
