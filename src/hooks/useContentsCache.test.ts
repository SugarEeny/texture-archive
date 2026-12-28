import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  getCache,
  setCache,
  clearCacheKey,
  invalidateCache,
  isStale,
  markFresh,
  subscribeToCacheInvalidation
} from './useContentsCache';
import type { Content } from '../types/ui';

const makeEntry = (items: Content[] = []) => ({ items, page: 1, totalPages: 1 });

describe('useContentsCache', () => {
  beforeEach(() => {
    // invalidateCache() はもう delete しない（stale マークのみ）ため、
    // テスト間の完全な状態リセットには clearCacheKey（ハード削除）を使う
    clearCacheKey('key1');
    clearCacheKey('key2');
    vi.useFakeTimers();
  });

  it('setCache したエントリを getCache で取得できる', () => {
    setCache('key1', makeEntry());
    expect(getCache('key1')).not.toBeNull();
  });

  it('存在しないキーは null を返す', () => {
    expect(getCache('nonexistent')).toBeNull();
  });

  it('TTL 経過後は null を返す', () => {
    setCache('key1', makeEntry());
    vi.advanceTimersByTime(5 * 60 * 1000 + 1);
    expect(getCache('key1')).toBeNull();
  });

  it('setCache 直後は isStale が false になる', () => {
    setCache('key1', makeEntry());
    expect(isStale('key1')).toBe(false);
  });

  it('invalidateCache(key) で特定キーのみ stale マークされる（データは残る）', () => {
    setCache('key1', makeEntry());
    setCache('key2', makeEntry());
    invalidateCache('key1');
    expect(getCache('key1')).not.toBeNull();
    expect(isStale('key1')).toBe(true);
    expect(isStale('key2')).toBe(false);
  });

  it('invalidateCache() で全件 stale マークされる（データは残る）', () => {
    setCache('key1', makeEntry());
    setCache('key2', makeEntry());
    invalidateCache();
    expect(getCache('key1')).not.toBeNull();
    expect(getCache('key2')).not.toBeNull();
    expect(isStale('key1')).toBe(true);
    expect(isStale('key2')).toBe(true);
  });

  it('markFresh で stale が解除される', () => {
    setCache('key1', makeEntry());
    invalidateCache('key1');
    expect(isStale('key1')).toBe(true);
    markFresh('key1');
    expect(isStale('key1')).toBe(false);
  });

  it('clearCacheKey は従来通りハード削除する', () => {
    setCache('key1', makeEntry());
    clearCacheKey('key1');
    expect(getCache('key1')).toBeNull();
  });
});

describe('subscribeToCacheInvalidation', () => {
  it('invalidateCache() が呼ばれるとリスナーが通知される', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToCacheInvalidation(listener);
    invalidateCache();
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('invalidateCache(key) でも全リスナーに通知される', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToCacheInvalidation(listener);
    invalidateCache('key1');
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('解除関数を呼ぶとリスナーが外れる', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToCacheInvalidation(listener);
    unsubscribe();
    invalidateCache();
    expect(listener).not.toHaveBeenCalled();
  });
});
