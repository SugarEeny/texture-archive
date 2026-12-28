// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import path from 'path';
import { createDb } from './prismaClient';
import type { PrismaClient } from './prismaClient';
import { expandPlatformIds } from './platformRedirect';
import { resolveSavedFilterRefs } from '../routes/contents/listQuery';

// platform_redirects を deleteMany するため専用 numbered DB を使う
const db = createDb(`file:${path.resolve(__dirname, '../../prisma/test228.db')}`);

/** platformRedirect のクエリ回数だけ数えるラッパ */
function countingDb(base: PrismaClient) {
  let calls = 0;
  const wrapped = {
    platformRedirect: {
      findMany: (args?: Parameters<PrismaClient['platformRedirect']['findMany']>[0]) => {
        calls += 1;
        return base.platformRedirect.findMany(args);
      }
    }
  } as unknown as PrismaClient;
  return { db: wrapped, queryCount: () => calls };
}

const mk = (name: string) => db.platform.create({ data: { name } }).then((p) => p.id);
const redirect = (fromPlatformId: number, toPlatformId: number) =>
  db.platformRedirect.create({
    data: { fromPlatformId, fromName: `旧${fromPlatformId}`, toPlatformId }
  });

beforeEach(async () => {
  await db.platformRedirect.deleteMany();
  await db.platform.deleteMany();
});

afterAll(async () => {
  await db.$disconnect();
});

describe('expandPlatformIds', () => {
  it('記録が無ければそのまま返す', async () => {
    const a = await mk('a');
    expect(await expandPlatformIds(db, [a])).toEqual([a]);
  });

  it('引き継がれた id は統合先に読み替える', async () => {
    const to = await mk('to');
    await redirect(9001, to);
    expect(await expandPlatformIds(db, [9001])).toEqual([to]);
  });

  it('同じ id に畳まれたら重複を除く（入力順を保つ）', async () => {
    const to = await mk('to');
    const other = await mk('other');
    await redirect(9001, to);
    expect(await expandPlatformIds(db, [other, 9001, to])).toEqual([other, to]);
  });

  it('記録の無い消えた id は落とさず残す', async () => {
    expect(await expandPlatformIds(db, [9999])).toEqual([9999]);
  });

  it('空なら DB を引かない', async () => {
    const { db: counting, queryCount } = countingDb(db);
    expect(await expandPlatformIds(counting, [])).toEqual([]);
    expect(queryCount()).toBe(0);
  });
});

const ADMIN_SCOPE = { userId: 'u', isAdmin: true, allowedMaturityIds: null, allowUnrated: true };

describe('resolveSavedFilterRefs', () => {
  it('pid を読み替えた platformIds を返す', async () => {
    const to = await mk('to');
    await redirect(9001, to);
    const r = await resolveSavedFilterRefs(db, { pid: '9001' }, ADMIN_SCOPE);
    expect(r.platformIds).toEqual([to]);
  });

  it('pid が無ければ platformIds は undefined（従来どおり query を使う）', async () => {
    const r = await resolveSavedFilterRefs(db, {}, ADMIN_SCOPE);
    expect(r.platformIds).toBeUndefined();
  });
});
