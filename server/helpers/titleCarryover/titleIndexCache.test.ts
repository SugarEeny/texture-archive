// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  getTitleIndex,
  invalidateTitleIndexCache,
  resetTitleIndexCacheForTest,
  TITLE_INDEX_TTL_MS
} from './titleIndexCache';
import type { PrismaClient } from '../prismaClient';

interface Row {
  id: number;
  title: string;
  thumbnailPath: string | null;
  maturityRatingId: string | null;
  createdAt: Date;
}

function fakeDb(rows: Row[]): { db: PrismaClient; findMany: ReturnType<typeof vi.fn> } {
  const findMany = vi.fn().mockResolvedValue(rows);
  return { db: { content: { findMany } } as unknown as PrismaClient, findMany };
}

const row = (id: number, title: string): Row => ({
  id,
  title,
  thumbnailPath: null,
  maturityRatingId: null,
  createdAt: new Date('2026-01-01T00:00:00Z')
});

beforeEach(() => {
  resetTitleIndexCacheForTest();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('getTitleIndex', () => {
  it('2回目はキャッシュから返り DB を引き直さない', async () => {
    const { db, findMany } = fakeDb([row(1, 'ダンジョン飯 1巻')]);

    await getTitleIndex(db);
    await getTitleIndex(db);

    expect(findMany).toHaveBeenCalledTimes(1);
  });

  it('無効化した直後は引き直す（登録した巻がすぐ候補に出る）', async () => {
    const { db, findMany } = fakeDb([row(1, 'ダンジョン飯 1巻')]);

    await getTitleIndex(db);
    invalidateTitleIndexCache();
    await getTitleIndex(db);

    expect(findMany).toHaveBeenCalledTimes(2);
  });

  it('同時に呼ばれても走査は1回だけ（in-flight を共有する）', async () => {
    const { db, findMany } = fakeDb([row(1, 'ダンジョン飯 1巻')]);

    const [a, b] = await Promise.all([getTitleIndex(db), getTitleIndex(db)]);

    expect(findMany).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
  });

  it('TTL を過ぎたら引き直す', async () => {
    vi.useFakeTimers();
    const { db, findMany } = fakeDb([row(1, 'ダンジョン飯 1巻')]);

    await getTitleIndex(db);
    vi.advanceTimersByTime(TITLE_INDEX_TTL_MS + 1);
    await getTitleIndex(db);

    expect(findMany).toHaveBeenCalledTimes(2);
  });

  it('巻数違いは同じ幹のバケットにまとまる', async () => {
    const { db } = fakeDb([
      row(1, 'ダンジョン飯 1巻'),
      row(2, 'ダンジョン飯 2巻'),
      row(3, '進撃の巨人 1巻')
    ]);

    const index = await getTitleIndex(db);
    const stem = index.rows.find((r) => r.id === 1)!.stem;

    expect(index.byStem.get(stem)!.map((i) => index.rows[i].id)).toEqual([1, 2]);
  });

  it('失敗はキャッシュせず次で再挑戦する', async () => {
    const findMany = vi
      .fn()
      .mockRejectedValueOnce(new Error('db down'))
      .mockResolvedValueOnce([row(1, 'ダンジョン飯 1巻')]);
    const db = { content: { findMany } } as unknown as PrismaClient;

    await expect(getTitleIndex(db)).rejects.toThrow('db down');
    const index = await getTitleIndex(db);

    expect(index.rows).toHaveLength(1);
    expect(findMany).toHaveBeenCalledTimes(2);
  });
});
