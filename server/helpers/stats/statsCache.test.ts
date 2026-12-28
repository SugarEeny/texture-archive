// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  buildStatsCacheKey,
  getCachedStat,
  invalidateStatsCache,
  resetStatsCacheForTest,
  statsCacheSizeForTest,
  STATS_CACHE_TTL_MS,
  STATS_CACHE_MAX_ENTRIES
} from './statsCache';

beforeEach(() => {
  resetStatsCacheForTest();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('getCachedStat', () => {
  it('同じキーなら2回目はローダーを呼ばずキャッシュを返す', async () => {
    const load = vi.fn().mockResolvedValue({ n: 1 });

    const first = await getCachedStat('k', load);
    const second = await getCachedStat('k', load);

    expect(load).toHaveBeenCalledTimes(1);
    expect(second).toBe(first);
  });

  it('キーが違えば別々に計算する', async () => {
    const load = vi.fn().mockResolvedValueOnce('a').mockResolvedValueOnce('b');

    expect(await getCachedStat('k1', load)).toBe('a');
    expect(await getCachedStat('k2', load)).toBe('b');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('TTL を過ぎたら再計算する', async () => {
    // 閲覧セッションは常に増えるので、storage のような明示的な無効化点を持てない。
    // 鮮度は TTL でしか担保できないため、期限切れの再計算をここで固定する
    vi.useFakeTimers();
    const load = vi.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(2);

    expect(await getCachedStat('k', load)).toBe(1);
    vi.advanceTimersByTime(STATS_CACHE_TTL_MS - 1);
    expect(await getCachedStat('k', load)).toBe(1);
    vi.advanceTimersByTime(2);
    expect(await getCachedStat('k', load)).toBe(2);
  });

  it('同時に呼ばれても計算は1回だけ（in-flight を共有する）', async () => {
    let resolve: ((v: string) => void) | undefined;
    const load = vi.fn().mockReturnValue(
      new Promise<string>((r) => {
        resolve = r;
      })
    );

    const a = getCachedStat('k', load);
    const b = getCachedStat('k', load);
    resolve?.('done');

    expect(await a).toBe('done');
    expect(await b).toBe('done');
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('失敗した計算はキャッシュにも in-flight にも残さない', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce('ok');

    await expect(getCachedStat('k', load)).rejects.toThrow('boom');
    expect(await getCachedStat('k', load)).toBe('ok');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('上限を超えると最も古いキーから捨てる', async () => {
    const load = vi.fn().mockImplementation(() => Promise.resolve(1));

    for (let i = 0; i <= STATS_CACHE_MAX_ENTRIES; i++) {
      await getCachedStat(`k${i}`, load);
    }

    expect(statsCacheSizeForTest()).toBe(STATS_CACHE_MAX_ENTRIES);
    // 最古（k0）は捨てられているので再計算になる
    const before = load.mock.calls.length;
    await getCachedStat('k0', load);
    expect(load.mock.calls.length).toBe(before + 1);
  });

  it('ヒットしたキーは最近使用として残る（LRU）', async () => {
    const load = vi.fn().mockImplementation(() => Promise.resolve(1));
    for (let i = 0; i < STATS_CACHE_MAX_ENTRIES; i++) await getCachedStat(`k${i}`, load);

    // k0 を触って末尾へ寄せてから 1 件溢れさせる。捨てられるのは k1 の側
    await getCachedStat('k0', load);
    await getCachedStat('overflow', load);

    const before = load.mock.calls.length;
    await getCachedStat('k0', load);
    expect(load.mock.calls.length).toBe(before);
  });

  it('force を渡すとキャッシュを無視して計算し直す', async () => {
    const load = vi.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(2);

    expect(await getCachedStat('k', load)).toBe(1);
    expect(await getCachedStat('k', load, { force: true })).toBe(2);
    // 再計算の結果が新しいキャッシュになる
    expect(await getCachedStat('k', load)).toBe(2);
  });
});

/**
 * タグの統合・分割のようなマスタの破壊的更新は、TTL を待つと消えたタグを
 * 0 件で返し続ける。明示的に捨てられることを固定する。
 */
describe('invalidateStatsCache', () => {
  it('指定した kind のキーだけ捨てる', async () => {
    const load = vi.fn().mockResolvedValue('v');
    await getCachedStat(buildStatsCacheKey('library', []), load);
    await getCachedStat(buildStatsCacheKey('money', ['all', 2026]), load);
    const before = load.mock.calls.length;

    invalidateStatsCache('library');

    await getCachedStat(buildStatsCacheKey('money', ['all', 2026]), load);
    expect(load.mock.calls.length).toBe(before); // money は残っている
    await getCachedStat(buildStatsCacheKey('library', []), load);
    expect(load.mock.calls.length).toBe(before + 1); // library は捨てられて再計算
  });

  it('kind を省略すると全て捨てる', async () => {
    const load = vi.fn().mockResolvedValue('v');
    await getCachedStat(buildStatsCacheKey('library', []), load);
    await getCachedStat(buildStatsCacheKey('money', ['all']), load);

    invalidateStatsCache();

    expect(statsCacheSizeForTest()).toBe(0);
  });

  it('前方一致は区切り文字の境界で判定する（"lib" で "library" を巻き込まない）', async () => {
    const load = vi.fn().mockResolvedValue('v');
    await getCachedStat(buildStatsCacheKey('library', []), load);
    const before = load.mock.calls.length;

    invalidateStatsCache('lib');

    await getCachedStat(buildStatsCacheKey('library', []), load);
    expect(load.mock.calls.length).toBe(before);
  });

  // storage の invalidateStorageUsageCache は in-flight を引き継ぐ（重い再走査の連打防止）が、
  // こちらは正しさが目的。走行中の集計は既に古い行を掴んでいるので採用しない
  it('走行中の集計は結果をキャッシュに書き戻さない', async () => {
    let resolveStale: ((v: string) => void) | undefined;
    const load = vi
      .fn()
      .mockReturnValueOnce(
        new Promise<string>((r) => {
          resolveStale = r;
        })
      )
      .mockResolvedValueOnce('new');

    const pending = getCachedStat('library', load);
    invalidateStatsCache('library');
    resolveStale?.('stale');
    await pending;

    // 無効化後の最初の呼び出しは走行中のものを引き継がず、新しく計算し直す
    expect(await getCachedStat('library', load)).toBe('new');
    expect(load).toHaveBeenCalledTimes(2);
    // 古い結果がキャッシュを上書きしていないこと
    expect(await getCachedStat('library', load)).toBe('new');
  });
});
