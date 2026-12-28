// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import path from 'path';
import { createDb } from '../prismaClient';
import { assertNoBorrowers } from './lenderGuard';
import { HttpError } from '../HttpError';

const testDbPath = path.resolve(__dirname, '../../../prisma/test109.db');
const db = createDb(`file:${testDbPath}`);

async function make(
  opts: { parentContentId?: number; fileSourceContentId?: number; deletedAt?: Date } = {}
): Promise<number> {
  const c = await db.content.create({ data: { title: '作品', contentTypeId: 'manga', ...opts } });
  return c.id;
}

const expectBlocked = async (ids: number[]): Promise<HttpError> => {
  try {
    await assertNoBorrowers(db, ids);
  } catch (e) {
    return e as HttpError;
  }
  throw new Error('ブロックされなかった');
};

beforeEach(async () => {
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
});
afterAll(async () => {
  await db.$disconnect();
});

describe('assertNoBorrowers', () => {
  it('借り手が居なければ通す', async () => {
    const id = await make();
    await expect(assertNoBorrowers(db, [id])).resolves.toBeUndefined();
  });

  it('借り手が居る貸し元は 409 で止める', async () => {
    const lender = await make();
    await make({ fileSourceContentId: lender });
    const err = await expectBlocked([lender]);
    expect(err.status).toBe(409);
  });

  it('どの作品が何に参照されているかを返す（画面で直せるように）', async () => {
    const lender = await make();
    const b1 = await make({ fileSourceContentId: lender });
    const b2 = await make({ fileSourceContentId: lender });
    const err = await expectBlocked([lender]);
    const blocked = (err.extra as { blocked: { id: number; borrowers: { id: number }[] }[] })
      .blocked;
    expect(blocked).toHaveLength(1);
    expect(blocked[0].id).toBe(lender);
    expect(blocked[0].borrowers.map((x) => x.id).sort()).toEqual([b1, b2].sort());
  });

  it('ゴミ箱にある借り手でも止める（復元されうるので参照は生きている）', async () => {
    const lender = await make();
    await make({ fileSourceContentId: lender, deletedAt: new Date() });
    expect((await expectBlocked([lender])).status).toBe(409);
  });

  it('子バリアントが貸し元でも止める（削除は子も巻き込む）', async () => {
    const parent = await make();
    const child = await make({ parentContentId: parent });
    await make({ fileSourceContentId: child });
    expect((await expectBlocked([parent])).status).toBe(409);
  });

  it('一括削除は 1 件でも貸し元が混ざれば全体を拒否する', async () => {
    // undo の無い操作を一部だけ実行するのが最悪。可視性による黙った絞り込みとは扱いを変える
    const plain = await make();
    const lender = await make();
    await make({ fileSourceContentId: lender });
    expect((await expectBlocked([plain, lender])).status).toBe(409);
  });

  it('借り手自身の削除は止めない', async () => {
    const lender = await make();
    const borrower = await make({ fileSourceContentId: lender });
    await expect(assertNoBorrowers(db, [borrower])).resolves.toBeUndefined();
  });

  it('空なら何もしない', async () => {
    await expect(assertNoBorrowers(db, [])).resolves.toBeUndefined();
  });

  it('存在しない id でも落ちない', async () => {
    await expect(assertNoBorrowers(db, [999_999])).resolves.toBeUndefined();
  });
});
