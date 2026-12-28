import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import type { CollectedItem } from '../../services/api/inboxApi';
import { makeCollectedResolved } from '../../test-utils/makeCollectedResolved';

vi.mock('../../services/api', () => ({
  api: {
    deleteCollected: vi.fn(),
    deleteCollectedBatch: vi.fn(),
    previewCollectedDelete: vi.fn()
  }
}));

import { api } from '../../services/api';
import { useCollectedDeletion } from './useCollectedDeletion';

const mockDelete = vi.mocked(api.deleteCollected);
const mockBatch = vi.mocked(api.deleteCollectedBatch);
const mockPreview = vi.mocked(api.previewCollectedDelete);

function item(id: number, linkedContent: CollectedItem['linkedContent'] = null): CollectedItem {
  return makeCollectedResolved({ collected: { id, linkedContent } }).collected;
}

function setup() {
  const removeItems = vi.fn();
  const onDeleted = vi.fn();
  const onError = vi.fn();
  const view = renderHook(() => useCollectedDeletion({ removeItems, onDeleted, onError }));
  return { ...view, removeItems, onDeleted, onError };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockDelete.mockResolvedValue({ deleted: 1 });
  mockBatch.mockResolvedValue({ deleted: 2 });
  mockPreview.mockResolvedValue({ total: 2, linked: 1, purchased: 1 });
});

describe('useCollectedDeletion', () => {
  it('最初は確認ダイアログを出さない', () => {
    const { result } = setup();
    expect(result.current.target).toBeNull();
    expect(result.current.busy).toBe(false);
  });

  it('単品は渡された購入の値をそのまま確認へ載せる', () => {
    const { result } = setup();
    act(() => {
      result.current.requestSingle(
        item(1),
        { purchasedAt: '2021/09/26', amount: '1,188 JPY', imported: true },
        false
      );
    });
    expect(result.current.target).toMatchObject({
      kind: 'single',
      purchase: { purchasedAt: '2021/09/26', amount: '1,188 JPY', imported: true },
      purchaseUnknown: false
    });
  });

  it('単品の確定で削除して一覧から外し、選択を解除する', async () => {
    const { result, removeItems, onDeleted } = setup();
    const target = item(7);
    act(() => result.current.requestSingle(target, null, false));
    act(() => result.current.confirm());

    await waitFor(() => expect(result.current.target).toBeNull());
    expect(mockDelete).toHaveBeenCalledWith(7);
    expect(removeItems).toHaveBeenCalledWith([target]);
    expect(onDeleted).toHaveBeenCalled();
  });

  it('一括は下見の内訳をあとから足す', async () => {
    const { result } = setup();
    const items = [item(1), item(2)];
    act(() => result.current.requestBulk(items));

    // 下見が届く前から確認は開いている（内訳だけ後追い）
    expect(result.current.target).toEqual({ kind: 'bulk', count: 2, breakdown: null });
    await waitFor(() =>
      expect(result.current.target).toEqual({
        kind: 'bulk',
        count: 2,
        breakdown: { linked: 1, purchased: 1 }
      })
    );
    expect(mockPreview).toHaveBeenCalledWith([1, 2]);
  });

  it('下見が失敗しても確認は開いたまま（内訳なしで進める）', async () => {
    mockPreview.mockRejectedValue(new Error('preview failed'));
    const { result, onError } = setup();
    act(() => result.current.requestBulk([item(1), item(2)]));

    await waitFor(() => expect(mockPreview).toHaveBeenCalled());
    expect(result.current.target).toEqual({ kind: 'bulk', count: 2, breakdown: null });
    expect(onError).not.toHaveBeenCalled();
  });

  it('一括の確定は id をまとめて送る', async () => {
    const { result, removeItems } = setup();
    const items = [item(3), item(4)];
    act(() => result.current.requestBulk(items));
    act(() => result.current.confirm());

    await waitFor(() => expect(result.current.target).toBeNull());
    expect(mockBatch).toHaveBeenCalledWith([3, 4]);
    expect(removeItems).toHaveBeenCalledWith(items);
  });

  it('0件の一括は何も開かない', () => {
    const { result } = setup();
    act(() => result.current.requestBulk([]));
    expect(result.current.target).toBeNull();
    expect(mockPreview).not.toHaveBeenCalled();
  });

  it('失敗したら一覧を触らず帯で知らせる', async () => {
    mockDelete.mockRejectedValue(new Error('削除できません'));
    const { result, removeItems, onDeleted, onError } = setup();
    act(() => result.current.requestSingle(item(5), null, false));
    act(() => result.current.confirm());

    await waitFor(() => expect(onError).toHaveBeenCalledWith('削除できません'));
    expect(removeItems).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
    expect(result.current.target).toBeNull();
  });

  it('キャンセルでは何も消さない', () => {
    const { result, removeItems } = setup();
    act(() => result.current.requestSingle(item(6), null, false));
    act(() => result.current.cancel());
    expect(result.current.target).toBeNull();
    expect(mockDelete).not.toHaveBeenCalled();
    expect(removeItems).not.toHaveBeenCalled();
  });
});
