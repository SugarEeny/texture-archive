import type { Content } from '../types/ui';

interface CacheEntry {
  items: Content[];
  page: number;
  totalPages: number;
  /**
   * 条件に一致する総件数。再マウント（キャッシュヒット）でも件数表示を保つため保持する。
   * 件数を必要としない書き込み元（ダッシュボードのウィジェット）もあるため任意。
   */
  totalCount?: number;
  timestamp: number;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, CacheEntry>();
const listeners = new Set<() => void>();
// invalidateCache() で消さず stale マークするキー（SWR）。ビューアー進捗保存等で
// 一覧キャッシュを即座に破棄すると、往復リマウント時に list.length===0 になり
// スクロール位置復元（ContentList.tsx の savedStateRef）が働かなくなるため、
// データは残したまま「古い」印だけ付けて背景更新（useInfiniteContents 側）に委ねる。
const staleKeys = new Set<string>();

export function getCache(key: string): Omit<CacheEntry, 'timestamp'> | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > CACHE_TTL_MS) {
    cache.delete(key);
    staleKeys.delete(key);
    return null;
  }
  return entry;
}

export function setCache(key: string, entry: Omit<CacheEntry, 'timestamp'>): void {
  cache.set(key, { ...entry, timestamp: Date.now() });
  staleKeys.delete(key);
}

export function clearCacheKey(key: string): void {
  cache.delete(key);
  staleKeys.delete(key);
}

// 全キーのハード削除。invalidateCache() は SWR 化により delete しなくなったため、
// テストのキャッシュキー跨ぎでの状態リセット専用に用意する（本番コードからは呼ばない）。
export function clearAllCache(): void {
  cache.clear();
  staleKeys.clear();
}

export function isStale(key: string): boolean {
  return staleKeys.has(key);
}

export function markFresh(key: string): void {
  staleKeys.delete(key);
}

export function invalidateCache(key?: string): void {
  if (key !== undefined) {
    staleKeys.add(key);
  } else {
    for (const k of cache.keys()) staleKeys.add(k);
  }
  listeners.forEach((l) => l());
}

export function subscribeToCacheInvalidation(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
