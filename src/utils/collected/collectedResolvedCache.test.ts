import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { CollectedResolved } from '../../services/api/inboxApi';
import { makeCollectedResolved } from '../../test-utils/makeCollectedResolved';

vi.mock('../../services/api', () => ({ api: { getCollectedResolved: vi.fn() } }));

import { api } from '../../services/api';
import {
  clearCollectedResolved,
  invalidateCollectedResolved,
  loadCollectedResolved,
  resetCollectedResolvedForTest
} from './collectedResolvedCache';

const mockResolved = vi.mocked(api.getCollectedResolved);

function resolvedOf(id: number): CollectedResolved {
  return makeCollectedResolved({ collected: { id } });
}

beforeEach(() => {
  vi.clearAllMocks();
  resetCollectedResolvedForTest();
});

describe('collectedResolvedCache', () => {
  it('clearCollectedResolved は全件を捨て、どの id も再フェッチになる', async () => {
    mockResolved.mockImplementation((id) => Promise.resolve(resolvedOf(id)));
    await Promise.all([loadCollectedResolved(1), loadCollectedResolved(2)]);
    clearCollectedResolved();
    await Promise.all([loadCollectedResolved(1), loadCollectedResolved(2)]);
    expect(mockResolved).toHaveBeenCalledTimes(4);
  });

  it('並行して同じ id を2回呼んでも getCollectedResolved は1回だけ発行され同じ値を返す', async () => {
    mockResolved.mockResolvedValue(resolvedOf(1));
    const [a, b] = await Promise.all([loadCollectedResolved(1), loadCollectedResolved(1)]);
    expect(mockResolved).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
  });

  it('別の id は別に発行される', async () => {
    mockResolved.mockImplementation((id) => Promise.resolve(resolvedOf(id)));
    await Promise.all([loadCollectedResolved(1), loadCollectedResolved(2)]);
    expect(mockResolved).toHaveBeenCalledTimes(2);
  });

  it('reject 後はキャッシュが破棄され、再呼び出しで再フェッチする', async () => {
    const err = new Error('取得失敗');
    mockResolved.mockRejectedValueOnce(err).mockResolvedValueOnce(resolvedOf(1));
    await expect(loadCollectedResolved(1)).rejects.toBe(err);
    // 破棄処理（別参照に付けた catch）のマイクロタスクを確実に消化してから再呼び出しする
    await new Promise((r) => setTimeout(r, 0));
    await expect(loadCollectedResolved(1)).resolves.toEqual(resolvedOf(1));
    expect(mockResolved).toHaveBeenCalledTimes(2);
  });

  it('invalidateCollectedResolved で明示的に破棄すると次回は再フェッチする', async () => {
    mockResolved.mockResolvedValue(resolvedOf(1));
    await loadCollectedResolved(1);
    invalidateCollectedResolved(1);
    await loadCollectedResolved(1);
    expect(mockResolved).toHaveBeenCalledTimes(2);
  });

  it('上限（20件）を超えたら最も古い id を破棄する（LRU）', async () => {
    mockResolved.mockImplementation((id) => Promise.resolve(resolvedOf(id)));
    for (let id = 1; id <= 21; id++) {
      await loadCollectedResolved(id);
    }
    expect(mockResolved).toHaveBeenCalledTimes(21);

    // id=1 は 21件目の挿入で押し出されているはずなので再フェッチが起きる
    await loadCollectedResolved(1);
    expect(mockResolved).toHaveBeenCalledTimes(22);

    // id=21（最近使った）はまだキャッシュに残っている
    await loadCollectedResolved(21);
    expect(mockResolved).toHaveBeenCalledTimes(22);
  });
});
