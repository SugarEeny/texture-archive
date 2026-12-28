import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../services/api', () => ({
  api: { getInboxCounts: vi.fn() }
}));

import { api } from '../services/api';
import {
  ensureInboxCountsLoaded,
  getInboxCountsSnapshot,
  invalidateInboxCounts,
  refreshInboxCounts,
  resetInboxCountsForTest,
  revalidateInboxCounts,
  seedInboxCountsForTest,
  subscribeInboxCounts
} from './inboxCountsStore';

const mockGet = vi.mocked(api.getInboxCounts);
const A = { metadata: 1, creators: 5, publishers: 0 };
const B = { metadata: 0, creators: 1, publishers: 0 };

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.clearAllMocks();
  resetInboxCountsForTest();
});

describe('inboxCountsStore', () => {
  it('未取得は null', () => {
    expect(getInboxCountsSnapshot()).toBeNull();
  });

  it('ensure を同時に呼んでも通信は 1 回', async () => {
    mockGet.mockResolvedValue(A);
    await Promise.all([ensureInboxCountsLoaded(), ensureInboxCountsLoaded()]);
    await ensureInboxCountsLoaded();
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(getInboxCountsSnapshot()).toEqual(A);
  });

  it('revalidate は取得中の通信に相乗りし、取得済みなら取り直す', async () => {
    const d = deferred<typeof A>();
    mockGet.mockReturnValueOnce(d.promise);
    const p1 = revalidateInboxCounts();
    const p2 = revalidateInboxCounts();
    d.resolve(A);
    await Promise.all([p1, p2]);
    expect(mockGet).toHaveBeenCalledTimes(1);
    mockGet.mockResolvedValueOnce(B);
    await revalidateInboxCounts();
    expect(mockGet).toHaveBeenCalledTimes(2);
    expect(getInboxCountsSnapshot()).toEqual(B);
  });

  it('refresh は取得中でも取り直し、古い世代の結果を書き戻さない', async () => {
    const old = deferred<typeof A>();
    mockGet.mockReturnValueOnce(old.promise);
    const p1 = ensureInboxCountsLoaded();
    mockGet.mockResolvedValueOnce(B);
    await refreshInboxCounts();
    expect(mockGet).toHaveBeenCalledTimes(2);
    expect(getInboxCountsSnapshot()).toEqual(B);
    old.resolve(A);
    await p1;
    expect(getInboxCountsSnapshot()).toEqual(B);
  });

  it('refresh が失敗したら前の値を保つ', async () => {
    seedInboxCountsForTest(A);
    mockGet.mockRejectedValueOnce(new Error('x'));
    await refreshInboxCounts();
    expect(getInboxCountsSnapshot()).toEqual(A);
  });

  it('reject の後は次の呼び出しで取り直せる', async () => {
    mockGet.mockRejectedValueOnce(new Error('x'));
    await ensureInboxCountsLoaded();
    expect(getInboxCountsSnapshot()).toBeNull();
    mockGet.mockResolvedValueOnce(A);
    await ensureInboxCountsLoaded();
    expect(mockGet).toHaveBeenCalledTimes(2);
    expect(getInboxCountsSnapshot()).toEqual(A);
  });

  it('invalidate で null に戻り、通知が届く', () => {
    seedInboxCountsForTest(A);
    const listener = vi.fn();
    const unsub = subscribeInboxCounts(listener);
    invalidateInboxCounts();
    expect(getInboxCountsSnapshot()).toBeNull();
    expect(listener).toHaveBeenCalled();
    unsub();
  });

  it('invalidate より前に始まった取得の結果は書き戻さない', async () => {
    const d = deferred<typeof A>();
    mockGet.mockReturnValueOnce(d.promise);
    const p = ensureInboxCountsLoaded();
    invalidateInboxCounts();
    d.resolve(A);
    await p;
    expect(getInboxCountsSnapshot()).toBeNull();
  });
});
