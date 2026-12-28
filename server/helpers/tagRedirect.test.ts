// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'path';
import { createDb } from './prismaClient';
import type { PrismaClient } from './prismaClient';
import {
  expandTagIds,
  invalidateTagRedirectCache,
  resetTagRedirectCacheForTest
} from './tagRedirect';

// tag / tagRedirect を deleteMany するため専用 numbered DB を使う。
// 「redirect が1件も存在しないか」をモジュールレベルにキャッシュする都合上、
// 共有 test.db だと他テストが入れた redirect でキャッシュの真偽が揺れる
const testDbPath = path.resolve(__dirname, '../../prisma/test70.db');
const db = createDb(`file:${testDbPath}`);

/**
 * 実 DB へ委譲しつつ tagRedirect のクエリ回数だけ数えるラッパ。
 * 「redirect が無い環境では一覧のホットパスにクエリを増やさない」が仕様なので、
 * 結果だけでなく発行回数を固定する必要がある
 */
function countingDb(base: PrismaClient) {
  let calls = 0;
  const wrapped = {
    tagRedirect: {
      findFirst: (args?: Parameters<PrismaClient['tagRedirect']['findFirst']>[0]) => {
        calls += 1;
        return base.tagRedirect.findFirst(args);
      },
      findMany: (args?: Parameters<PrismaClient['tagRedirect']['findMany']>[0]) => {
        calls += 1;
        return base.tagRedirect.findMany(args);
      }
    }
  } as unknown as PrismaClient;
  return { db: wrapped, queryCount: () => calls };
}

const createTag = (id: number) => db.tag.create({ data: { id, title: `tag-${id}` } });

const createRedirect = (fromTagId: number, toTagId: number) =>
  db.tagRedirect.create({ data: { fromTagId, fromTitle: `tag-${fromTagId}`, toTagId } });

const clean = async () => {
  await db.tagRedirect.deleteMany();
  await db.tag.deleteMany();
};

beforeEach(async () => {
  await clean();
  resetTagRedirectCacheForTest();
});
afterEach(clean);

describe('expandTagIds', () => {
  it('空配列は空配列を返し、クエリを撃たない', async () => {
    const { db: spy, queryCount } = countingDb(db);

    expect(await expandTagIds(spy, [])).toEqual([]);
    expect(queryCount()).toBe(0);
  });

  it('redirect が1件も無ければ ID をそのまま単一グループにし、2回目以降はクエリ 0 回', async () => {
    const { db: spy, queryCount } = countingDb(db);

    expect(await expandTagIds(spy, [1, 2])).toEqual([[1], [2]]);
    const afterFirst = queryCount();

    expect(await expandTagIds(spy, [3])).toEqual([[3]]);
    // 存在確認の1回だけで、以降はキャッシュから即答する
    expect(queryCount()).toBe(afterFirst);
  });

  it('1→1 の redirect は引き継ぎ先へ置き換える', async () => {
    await createTag(34);
    await createRedirect(12, 34);

    expect(await expandTagIds(db, [12])).toEqual([[34]]);
  });

  it('1→N の redirect は AND グループ（1つの配列）にまとめる', async () => {
    await createTag(34);
    await createTag(56);
    await createRedirect(12, 34);
    await createRedirect(12, 56);

    const groups = await expandTagIds(db, [12]);

    expect(groups).toHaveLength(1);
    expect([...groups[0]].sort((a, b) => a - b)).toEqual([34, 56]);
  });

  it('生きているタグと消えたタグが混在しても順序を保つ', async () => {
    await createTag(34);
    await createTag(56);
    await createTag(78);
    await createRedirect(12, 34);
    await createRedirect(12, 56);

    const groups = await expandTagIds(db, [12, 78]);

    expect(groups).toHaveLength(2);
    expect([...groups[0]].sort((a, b) => a - b)).toEqual([34, 56]);
    expect(groups[1]).toEqual([78]);
  });

  // 「存在しないタグで絞る = 0件」という現在の挙動を変えないため、
  // 引き継ぎ先が無い ID は落とさずそのまま返す
  it('redirect の無い ID は消えたタグでも [id] のまま返す', async () => {
    await createTag(34);
    await createRedirect(12, 34);

    expect(await expandTagIds(db, [999])).toEqual([[999]]);
  });

  // 連鎖は登録時に畳んである前提なので辿らない（無限ループと N+1 を作らない）
  it('redirect は1ホップだけ引き、連鎖は辿らない', async () => {
    await createTag(34);
    await createTag(99);
    await createRedirect(12, 34);
    await createRedirect(34, 99);

    expect(await expandTagIds(db, [12])).toEqual([[34]]);
  });

  it('redirect はあるが該当しない ID はそのまま返す', async () => {
    await createTag(34);
    await createRedirect(12, 34);

    expect(await expandTagIds(db, [78])).toEqual([[78]]);
  });

  it('invalidateTagRedirectCache を呼ぶと redirect の新規登録が反映される', async () => {
    // 先に「redirect 無し」をキャッシュさせる
    expect(await expandTagIds(db, [12])).toEqual([[12]]);

    await createTag(34);
    await createRedirect(12, 34);
    expect(await expandTagIds(db, [12])).toEqual([[12]]);

    invalidateTagRedirectCache();
    expect(await expandTagIds(db, [12])).toEqual([[34]]);
  });
});
