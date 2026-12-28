import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import type { PublisherInboxItem } from '../../../services/api/inboxPublishersApi';

vi.mock('../../../services/api', () => ({
  api: { deletePublisherProfile: vi.fn(), deletePublisherProfiles: vi.fn() }
}));
vi.mock('../../../utils/inboxCountsStore', () => ({
  refreshInboxCounts: vi.fn().mockResolvedValue(undefined)
}));

import { api } from '../../../services/api';
import { refreshInboxCounts } from '../../../utils/inboxCountsStore';
import { usePublisherDeletion } from './usePublisherDeletion';

const mockOne = vi.mocked(api.deletePublisherProfile);
const mockMany = vi.mocked(api.deletePublisherProfiles);
const mockCounts = vi.mocked(refreshInboxCounts);

const item = (profileId: number, remembered: PublisherInboxItem['remembered'] = null) =>
  ({ profileId, name: `P${profileId}`, platform: 'DLsite', remembered }) as PublisherInboxItem;

function setup() {
  const refresh = vi.fn().mockResolvedValue(undefined);
  const onDeleted = vi.fn();
  const onError = vi.fn();
  const view = renderHook(() => usePublisherDeletion({ refresh, onDeleted, onError }));
  return { ...view, refresh, onDeleted, onError };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockOne.mockResolvedValue({ deleted: 1 });
  mockMany.mockResolvedValue({ deleted: 2 });
  mockCounts.mockResolvedValue(undefined);
});

describe('usePublisherDeletion', () => {
  it('最初は確認を出さない', () => {
    const { result } = setup();
    expect(result.current.target).toBeNull();
    expect(result.current.busy).toBe(false);
  });

  it('単品の要求で確認の対象が立ち、キャンセルで閉じる', () => {
    const { result } = setup();
    act(() => result.current.requestSingle(item(1)));
    expect(result.current.target).toMatchObject({ kind: 'single' });
    act(() => result.current.cancel());
    expect(result.current.target).toBeNull();
  });

  it('単品の確定は 1 件の口を呼び、一覧と件数を取り直して閉じる', async () => {
    const { result, refresh, onDeleted } = setup();
    act(() => result.current.requestSingle(item(7)));
    act(() => result.current.confirm());
    await waitFor(() => expect(result.current.target).toBeNull());
    expect(mockOne).toHaveBeenCalledWith(7);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(mockCounts).toHaveBeenCalledTimes(1);
    expect(onDeleted).toHaveBeenCalledTimes(1);
  });

  it('まとめての確定は一括の口へ id を渡す', async () => {
    const { result } = setup();
    act(() => result.current.requestBulk([item(1), item(2)]));
    expect(result.current.target).toMatchObject({ kind: 'bulk' });
    act(() => result.current.confirm());
    await waitFor(() => expect(result.current.target).toBeNull());
    expect(mockMany).toHaveBeenCalledWith([1, 2]);
  });

  it('0 件のまとめては開かない', () => {
    const { result } = setup();
    act(() => result.current.requestBulk([]));
    expect(result.current.target).toBeNull();
  });

  it('失敗はエラーを出して取り直さず、閉じる', async () => {
    mockOne.mockRejectedValue(new Error('だめ'));
    const { result, refresh, onDeleted, onError } = setup();
    act(() => result.current.requestSingle(item(1)));
    act(() => result.current.confirm());
    await waitFor(() => expect(onError).toHaveBeenCalledWith('だめ'));
    expect(refresh).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
    expect(result.current.target).toBeNull();
  });

  it('実行中は二度押ししても 1 回しか送らない', async () => {
    let resolve: (v: { deleted: number }) => void = () => {};
    mockOne.mockReturnValue(new Promise((r) => (resolve = r)));
    const { result } = setup();
    act(() => result.current.requestSingle(item(1)));
    act(() => {
      result.current.confirm();
      result.current.confirm();
    });
    expect(result.current.busy).toBe(true);
    expect(mockOne).toHaveBeenCalledTimes(1);
    await act(async () => resolve({ deleted: 1 }));
    await waitFor(() => expect(result.current.busy).toBe(false));
  });
});
