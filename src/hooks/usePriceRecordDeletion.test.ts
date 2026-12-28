import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { usePriceRecordDeletion } from './usePriceRecordDeletion';
import { api } from '../services/api';
import { createMockPriceRecord } from '../test-utils/mockContentDetail';

vi.mock('../services/api');

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.deletePriceRecord).mockResolvedValue(undefined);
});

describe('usePriceRecordDeletion', () => {
  it('最初は確認ダイアログを出さない', () => {
    const { result } = renderHook(() => usePriceRecordDeletion(1));
    expect(result.current.target).toBeNull();
    expect(result.current.busy).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.deletedIds.size).toBe(0);
  });

  it('request で target が立つ', () => {
    const { result } = renderHook(() => usePriceRecordDeletion(1));
    act(() => result.current.request(createMockPriceRecord()));
    expect(result.current.target).toEqual(createMockPriceRecord());
  });

  it('cancel で閉じる', () => {
    const { result } = renderHook(() => usePriceRecordDeletion(1));
    act(() => result.current.request(createMockPriceRecord()));
    act(() => result.current.cancel());
    expect(result.current.target).toBeNull();
    expect(api.deletePriceRecord).not.toHaveBeenCalled();
  });

  it('confirm で API を呼び deletedIds に入れて閉じる', async () => {
    const { result } = renderHook(() => usePriceRecordDeletion(42));
    act(() => result.current.request(createMockPriceRecord({ id: 'p9' })));
    act(() => result.current.confirm());

    await waitFor(() => expect(result.current.target).toBeNull());
    expect(api.deletePriceRecord).toHaveBeenCalledWith(42, 'p9');
    expect(result.current.deletedIds.has('p9')).toBe(true);
    expect(result.current.busy).toBe(false);
  });

  it('失敗したら deletedIds は増えず error が立ち、ダイアログは閉じる', async () => {
    vi.mocked(api.deletePriceRecord).mockRejectedValue(new Error('削除できません'));
    const { result } = renderHook(() => usePriceRecordDeletion(1));
    act(() => result.current.request(createMockPriceRecord({ id: 'p1' })));
    act(() => result.current.confirm());

    await waitFor(() => expect(result.current.error).toBe('削除できません'));
    expect(result.current.target).toBeNull();
    expect(result.current.deletedIds.size).toBe(0);
  });

  it('busy 中の二重 confirm は API を1回しか呼ばない', async () => {
    const { result } = renderHook(() => usePriceRecordDeletion(1));
    act(() => result.current.request(createMockPriceRecord()));
    act(() => {
      result.current.confirm();
      result.current.confirm();
    });

    await waitFor(() => expect(result.current.target).toBeNull());
    expect(api.deletePriceRecord).toHaveBeenCalledTimes(1);
  });

  it('dismissError で error を消せる', async () => {
    vi.mocked(api.deletePriceRecord).mockRejectedValue(new Error('失敗'));
    const { result } = renderHook(() => usePriceRecordDeletion(1));
    act(() => result.current.request(createMockPriceRecord()));
    act(() => result.current.confirm());
    await waitFor(() => expect(result.current.error).toBe('失敗'));

    act(() => result.current.dismissError());
    expect(result.current.error).toBeNull();
  });
});
