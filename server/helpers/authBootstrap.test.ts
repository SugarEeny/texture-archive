// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { createDb } from './prismaClient';
import { runAuthBootstrap, promoteLegacyAdmin } from './authBootstrap';
import { readSetupToken, ensureSetupToken } from './setupToken';

// user を deleteMany するため専用 numbered DB を使う。test37 は auth.test.ts が
// 同じく user を deleteMany しており、fileParallelism 有効下で衝突するため相乗りしない
const testDbPath = path.resolve(__dirname, '../../prisma/test39.db');
const db = createDb(`file:${testDbPath}`);

let dataDir: string;

const clean = async () => {
  await db.session.deleteMany();
  await db.user.deleteMany();
};

beforeEach(async () => {
  await clean();
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-auth-bootstrap-'));
});

afterEach(async () => {
  await clean();
  await fs.rm(dataDir, { recursive: true, force: true });
});

describe('runAuthBootstrap', () => {
  it('ユーザーが0人ならセットアップトークンを発行し、ユーザーは作らない', async () => {
    await runAuthBootstrap(db, dataDir);

    expect(await db.user.count()).toBe(0);
    expect(await readSetupToken(dataDir)).not.toBeNull();
  });

  it('2回起動してもトークンは変わらない', async () => {
    // 再起動でトークンが変わると、起動ログを控えた利用者がセットアップできなくなる
    await runAuthBootstrap(db, dataDir);
    const first = await readSetupToken(dataDir);
    await runAuthBootstrap(db, dataDir);

    expect(await readSetupToken(dataDir)).toBe(first);
  });

  it('既にユーザーが居る場合はトークンを削除する', async () => {
    // auth:reset 等 web 以外の経路でユーザーが作られた場合に古いトークンを残さない
    await ensureSetupToken(dataDir);
    await db.user.create({ data: { username: 'existing', passwordHash: 'x', role: 'admin' } });
    await runAuthBootstrap(db, dataDir);

    expect(await db.user.count()).toBe(1);
    expect(await readSetupToken(dataDir)).toBeNull();
  });
});

describe('promoteLegacyAdmin', () => {
  it('ユーザーが1人だけで admin が居ない DB は、その1人を admin に昇格する', async () => {
    await db.user.create({ data: { username: 'legacy', passwordHash: 'x' } });
    await promoteLegacyAdmin(db);

    const user = await db.user.findUnique({ where: { username: 'legacy' } });
    expect(user?.role).toBe('admin');
  });

  it('admin が既に居る場合は何もしない', async () => {
    await db.user.create({ data: { username: 'a', passwordHash: 'x', role: 'admin' } });
    await db.user.create({ data: { username: 'b', passwordHash: 'x' } });
    await promoteLegacyAdmin(db);

    const b = await db.user.findUnique({ where: { username: 'b' } });
    expect(b?.role).toBe('user');
  });

  // 恒久的な「admin 0人なら最古を昇格」は、admin が自分を降格させた後の再起動で
  // 無関係なユーザーが黙って昇格する権限昇格経路になる。複数ユーザー時は昇格しない
  it('複数ユーザーが居て admin が0人でも昇格しない', async () => {
    await db.user.create({ data: { username: 'a', passwordHash: 'x' } });
    await db.user.create({ data: { username: 'b', passwordHash: 'x' } });
    await promoteLegacyAdmin(db);

    expect(await db.user.count({ where: { role: 'admin' } })).toBe(0);
  });
});
