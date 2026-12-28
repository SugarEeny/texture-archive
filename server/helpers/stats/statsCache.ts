/**
 * 統計の重い集計結果を使い回すためのキャッシュ。
 *
 * 集計は 1 リクエストで複数の `$queryRaw` / `groupBy` を撃つ。統計ページは
 * 7 エンドポイントを同時に叩き、期間セレクタを操作するたびに全部が再送されるので、
 * 素通しだと同じ集計が何度も走る。
 *
 * `server/helpers/storage/usage/cache.ts` は「キー無しの単一値 + 明示的な無効化」だが、
 * 統計はそのままでは使えない:
 *   - 結果が `scope` / 期間 / 粒度で変わる → **キー付き**にする必要がある
 *   - ViewSession / TransferHourly はハートビートのたびに増える → 明示的な無効化点を
 *     置けない。鮮度は **TTL** で担保する
 *
 * server-performance 規約の3点セット:
 *   ① 無効化戦略（TTL {@link STATS_CACHE_TTL_MS} + `force`）
 *   ② 上限（LRU {@link STATS_CACHE_MAX_ENTRIES}）
 *   ③ テスト専用 {@link resetStatsCacheForTest}
 *
 * **視聴制限（AccessScope）に依存する値をここへ入れてはいけない。**
 * キャッシュは全ユーザーで共有されるため、絞り込み前の集計だけを載せ、
 * 制限の適用は呼び出し側がリクエストごとに行う（storage/overview.ts と同じ分担）。
 * scope=me の集計は**キーに userId を含める**こと（{@link buildStatsCacheKey}）。
 */

/** 鮮度の上限。閲覧直後の統計が 1 分遅れて見えるのは許容し、集計の再実行を抑える */
export const STATS_CACHE_TTL_MS = 60_000;

/** 保持するキー数。scope × 期間 × 粒度 の組み合わせが数人分載る程度 */
export const STATS_CACHE_MAX_ENTRIES = 32;

interface CacheEntry {
  value: unknown;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<unknown>>();

/**
 * 無効化の世代。`invalidateStatsCache` のたびに進める。
 * 走行中の集計は「開始時の世代」を覚えておき、世代が変わっていたら結果を
 * **キャッシュに書き戻さない**（書き戻すと無効化した直後に古い集計が復活する）。
 */
let generation = 0;

/** テスト専用: キャッシュと進行中の計算を全て捨てる */
export function resetStatsCacheForTest(): void {
  invalidateStatsCache();
}

/** `kind` 由来のキーか。`lib` が `library` を巻き込まないよう区切りの境界で見る */
function matchesKind(key: string, kind: string): boolean {
  return key === kind || key.startsWith(`${kind}|`);
}

/**
 * キー先頭一致でキャッシュを捨てる。マスタの破壊的更新（タグ統合等）の後始末用。
 * `kind` 省略で全件。
 *
 * `server/helpers/storage/usage/cache.ts` の `invalidateStorageUsageCache` と役割は同じだが、
 * **こちらは in-flight も捨てる**。あちらの「force は in-flight を引き継ぐ」は重い再走査の
 * 連打防止が目的で、多少古くても走行中のものを使い回す方が得。こちらは正しさが目的で、
 * 走行中の集計は既に古い行（統合前のタグ）を掴んでいるため使い回してはいけない。
 */
export function invalidateStatsCache(kind?: string): void {
  generation++;
  if (kind === undefined) {
    cache.clear();
    inFlight.clear();
    return;
  }
  for (const key of [...cache.keys()]) if (matchesKind(key, kind)) cache.delete(key);
  for (const key of [...inFlight.keys()]) if (matchesKind(key, kind)) inFlight.delete(key);
}

/** テスト専用: 現在のキー数 */
export function statsCacheSizeForTest(): number {
  return cache.size;
}

/**
 * キャッシュキーを組む。**scope=me は必ず userId を含める**
 * （含めないと他人の集計がそのまま返る）。
 */
export function buildStatsCacheKey(
  kind: string,
  parts: readonly (string | number | null)[]
): string {
  return [kind, ...parts.map((p) => (p === null ? '-' : String(p)))].join('|');
}

/**
 * キャッシュ経由で集計を得る。同じキーの計算が進行中なら、その Promise を共有する
 * （統計ページの初回表示で 7 本のリクエストが同時に走るため、共有しないと同じ集計が並走する）。
 */
export function getCachedStat<T>(
  key: string,
  load: () => Promise<T>,
  opts: { force?: boolean } = {}
): Promise<T> {
  if (opts.force) cache.delete(key);
  else {
    const hit = cache.get(key);
    if (hit && hit.expiresAt > Date.now()) {
      // LRU: 参照したキーを末尾へ寄せて、最近使ったものが先に捨てられないようにする
      cache.delete(key);
      cache.set(key, hit);
      return Promise.resolve(hit.value as T);
    }
    if (hit) cache.delete(key);
    const pending = inFlight.get(key);
    if (pending) return pending as Promise<T>;
  }

  // クリアは解決コールバック内で行う。別チェーン（.finally 等）に載せると呼び出し側の
  // await 再開より 1 マイクロタスク遅れ、その隙に古い Promise が返る（storage の cache と同じ理由）
  let promise: Promise<T> | null = null;
  const clear = (): void => {
    if (inFlight.get(key) === promise) inFlight.delete(key);
  };
  const startedAt = generation;
  promise = load().then(
    (value) => {
      // 走行中に無効化されていたら書き戻さない。世代は全 kind 共通なので
      // 無関係な kind の無効化でも 1 回だけ再計算になるが、正しさ側へ倒す
      if (startedAt === generation) store(key, value);
      clear();
      return value;
    },
    (err: unknown) => {
      // 失敗はキャッシュしない（次のリクエストで再挑戦させる）
      clear();
      throw err;
    }
  );
  inFlight.set(key, promise);
  return promise;
}

function store(key: string, value: unknown): void {
  cache.delete(key);
  cache.set(key, { value, expiresAt: Date.now() + STATS_CACHE_TTL_MS });
  while (cache.size > STATS_CACHE_MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}
