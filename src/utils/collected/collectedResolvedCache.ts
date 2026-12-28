/**
 * 責務: `GET /inbox/collected/:id/resolved` のモジュールレベル in-flight Promise キャッシュ
 *       + LRU 上限20（`docs/patterns.md`「モジュールレベルキャッシュ + テスト専用 reset export」）
 * 利用元: useCollectedDetail
 * 依存: api.getCollectedResolved
 * 注意: ファイル由来のデータではないため stamp 検証は不要。reject した Promise はキャッシュに
 *       残さない（再選択で再試行できるようにする。破棄は保存する元 Promise と別参照の catch で
 *       行い unhandled rejection も防ぐ）。採用して鍵が入った後など、サーバ側の状態が変わった
 *       採録は invalidateCollectedResolved(id) で明示的に破棄する
 */
import { api } from '../../services/api';
import type { CollectedResolved } from '../../services/api/inboxApi';

const CACHE_MAX = 20;
const cache = new Map<number, Promise<CollectedResolved>>();

/** 採録の resolved を取得する。進行中/解決済みの取得があれば同じ Promise を共有する */
export function loadCollectedResolved(id: number): Promise<CollectedResolved> {
  const cached = cache.get(id);
  if (cached) {
    // LRU: ヒット時は末尾へ移動して最近使用を記録
    cache.delete(id);
    cache.set(id, cached);
    return cached;
  }
  const p = api.getCollectedResolved(id);
  p.catch(() => {
    // 失敗した Promise をキャッシュに残さない（他の呼び出しで上書き済みなら触らない）
    if (cache.get(id) === p) cache.delete(id);
  });
  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(id, p);
  return p;
}

/** 採用して鍵が入った後など、サーバ側の状態が変わった採録のキャッシュを破棄する */
export function invalidateCollectedResolved(id: number): void {
  cache.delete(id);
}

/** 全件を捨てる（「更新」で一覧を取り直すとき、選択中の採録の照合結果も新しく引き直させる） */
export function clearCollectedResolved(): void {
  cache.clear();
}

/** テスト専用: モジュールレベルキャッシュを破棄する */
export function resetCollectedResolvedForTest(): void {
  cache.clear();
}
