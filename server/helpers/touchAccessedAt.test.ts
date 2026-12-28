// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import path from 'path';
import { createDb } from './prismaClient';
import { touchAccessedAt } from './touchAccessedAt';

// content を deleteMany するため専用 numbered DB を使う（共有 test.db だと並列衝突する）
const testDbPath = path.resolve(__dirname, '../../prisma/test83.db');
const db = createDb(`file:${testDbPath}`);

const PREFIX = '__touch_accessed_test__';

/** 自分が作った行だけを消す（専用 DB でもテスト間の残骸を持ち越さないため） */
const clean = async () => {
  await db.content.deleteMany({ where: { title: { startsWith: PREFIX } } });
};

/**
 * 格納されている生の文字列を読む。`CAST(... AS TEXT)` が要る — 素で SELECT すると
 * Prisma が Date へ変換してしまい、書式（オフセット表記）の検証ができない
 */
async function readStamps(id: number): Promise<{ updatedAt: string; accessedAt: string | null }> {
  const rows = await db.$queryRaw<{ ua: string; aa: string | null }[]>`
    SELECT CAST(updated_at AS TEXT) AS ua, CAST(accessed_at AS TEXT) AS aa
    FROM contents WHERE id = ${id}`;
  return { updatedAt: rows[0].ua, accessedAt: rows[0].aa };
}

async function createContent(title: string, parentContentId?: number): Promise<number> {
  const c = await db.content.create({
    data: { title, contentTypeId: 'manga', ...(parentContentId ? { parentContentId } : {}) }
  });
  return c.id;
}

beforeEach(async () => {
  await clean();
  await db.contentType.upsert({
    where: { id: 'manga' },
    update: {},
    create: { id: 'manga', name: '漫画' }
  });
});
afterEach(clean);
afterAll(async () => {
  await db.$disconnect();
});

describe('touchAccessedAt', () => {
  it('accessedAt を現在時刻で更新する', async () => {
    const id = await createContent(`${PREFIX}1`);
    const before = await readStamps(id);

    await touchAccessedAt(db, id);

    const after = await readStamps(id);
    expect(after.accessedAt).not.toBe(before.accessedAt);
    expect(Date.parse(after.accessedAt as string)).toBeGreaterThan(Date.now() - 60_000);
  });

  it('updatedAt を変えない', async () => {
    // updatedAt が動くと page.ts の ETag と mediaApi の ?v= が変わり、
    // 作品を開くたびに全ページのブラウザキャッシュが無効化される
    const id = await createContent(`${PREFIX}2`);
    const before = await readStamps(id);

    await touchAccessedAt(db, id);

    const after = await readStamps(id);
    expect(after.updatedAt).toBe(before.updatedAt);
  });

  it('保存形式を既存行と揃える（TEXT / +00:00 オフセット付き）', async () => {
    // Date や epoch をそのままバインドすると書式が混ざり、ソートと範囲比較が壊れる
    const id = await createContent(`${PREFIX}3`);

    await touchAccessedAt(db, id);

    const { accessedAt } = await readStamps(id);
    expect(accessedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}\+00:00$/);
  });

  it('バリアントを渡すと親（root）の行を更新する', async () => {
    // 一覧・ダッシュボードは parentContentId: null で本体しか返さないため、
    // 子を更新しても「最近見た作品」に浮上しない
    const parentId = await createContent(`${PREFIX}parent`);
    const childId = await createContent(`${PREFIX}child`, parentId);

    await touchAccessedAt(db, childId);

    const parent = await readStamps(parentId);
    const child = await readStamps(childId);
    expect(parent.accessedAt).not.toBeNull();
    expect(child.accessedAt).toBeNull();
  });

  it('存在しない id では何も起きない（例外を投げない）', async () => {
    await expect(touchAccessedAt(db, 999_999_999)).resolves.toBeUndefined();
  });
});
