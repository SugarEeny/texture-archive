// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import { createDb } from '../../helpers/prismaClient';
import { createApiKeysRouter } from './apiKeys';
import { errorHandler } from '../../middleware/errorHandler';
import { hashApiKeyToken } from '../../helpers/apiKeyToken';

// user / apiKey を deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../../prisma/test64.db');
const db = createDb(`file:${testDbPath}`);

const ADMIN_ID = 'ak-admin';
const USER_ID = 'ak-user';
const IDS = [ADMIN_ID, USER_ID];

/**
 * 本番では `/api/auth` 配下にマウントされ、各サブルータが Cookie 専用の
 * requireAuth を自前適用する。ここでは認証の関心を切り離し req.user を直接載せる。
 */
let currentUser: { id: string; username: string; role: string } | null = null;

const app = express();
app.use(express.json());
app.use('/api/auth', (req, _res, next) => {
  if (currentUser) req.user = currentUser;
  next();
});
app.use('/api/auth', createApiKeysRouter(db));
app.use(errorHandler);

const asAdmin = () => {
  currentUser = { id: ADMIN_ID, username: ADMIN_ID, role: 'admin' };
};
const asUser = () => {
  currentUser = { id: USER_ID, username: USER_ID, role: 'user' };
};

beforeEach(async () => {
  await db.apiKey.deleteMany({ where: { userId: { in: IDS } } });
  await db.user.deleteMany({ where: { id: { in: IDS } } });
  await db.user.create({
    data: { id: ADMIN_ID, username: ADMIN_ID, passwordHash: 'test-only', role: 'admin' }
  });
  await db.user.create({
    data: { id: USER_ID, username: USER_ID, passwordHash: 'test-only', role: 'user' }
  });
  asAdmin();
});

afterAll(async () => {
  await db.apiKey.deleteMany({ where: { userId: { in: IDS } } });
  await db.user.deleteMany({ where: { id: { in: IDS } } });
  await db.$disconnect();
});

const create = (body: Record<string, unknown>) =>
  request(app).post('/api/auth/api-keys').send(body);

describe('POST /api/auth/api-keys', () => {
  it('生トークンを発行時にだけ返す', async () => {
    const res = await create({ name: 'フォトフレーム', scopes: ['files:read', 'media:read'] });
    expect(res.status).toBe(201);
    expect(res.body.token).toMatch(/^ta_/);
    expect(res.body.key).toMatchObject({ name: 'フォトフレーム', prefix: expect.any(String) });
    expect(res.body.key.scopes).toEqual(['files:read', 'media:read']);

    // 一覧にはトークンもハッシュも出さない
    const list = await request(app).get('/api/auth/api-keys');
    expect(JSON.stringify(list.body)).not.toContain(res.body.token);
    expect(JSON.stringify(list.body)).not.toContain('tokenHash');
  });

  it('DB にはハッシュだけを保存する', async () => {
    const res = await create({ name: 'k', scopes: ['contents:read'] });
    const row = await db.apiKey.findUniqueOrThrow({
      where: { tokenHash: hashApiKeyToken(res.body.token) }
    });
    // 生トークンがどのカラムにも残っていないこと
    expect(JSON.stringify(row)).not.toContain(res.body.token);
  });

  it('name が空なら 400', async () => {
    expect((await create({ name: '  ', scopes: ['contents:read'] })).status).toBe(400);
    expect((await create({ scopes: ['contents:read'] })).status).toBe(400);
  });

  it('スコープが空・不正なら 400', async () => {
    expect((await create({ name: 'k', scopes: [] })).status).toBe(400);
    expect((await create({ name: 'k' })).status).toBe(400);
    expect((await create({ name: 'k', scopes: ['contents:teleport'] })).status).toBe(400);
  });

  it('user は自分が行使できないスコープを要求できない', async () => {
    // 付けても writeGuard で必ず 403 になるスコープを黙って発行すると、
    // 「権限があるのに動かないキー」ができて原因の切り分けが難しくなる
    asUser();
    const res = await create({ name: 'k', scopes: ['contents:read', 'admin'] });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('admin');
  });

  it('user でも個人状態のスコープなら発行できる', async () => {
    asUser();
    const res = await create({ name: 'k', scopes: ['contents:read', 'progress:write'] });
    expect(res.status).toBe(201);
  });

  it('有効期限を日数で指定できる', async () => {
    const res = await create({ name: 'k', scopes: ['contents:read'], expiresInDays: 30 });
    expect(res.status).toBe(201);
    const expiresAt = new Date(res.body.key.expiresAt).getTime();
    // 30日後±1日に収まっていれば意図どおり（実行時刻の揺れを許容する）
    const expected = Date.now() + 30 * 86_400_000;
    expect(Math.abs(expiresAt - expected)).toBeLessThan(86_400_000);
  });

  it('期限を指定しなければ無期限', async () => {
    const res = await create({ name: 'k', scopes: ['contents:read'] });
    expect(res.body.key.expiresAt).toBeNull();
  });
});

describe('GET /api/auth/api-keys', () => {
  it('自分のキーだけを返す', async () => {
    await create({ name: 'admin-key', scopes: ['contents:read'] });
    asUser();
    await create({ name: 'user-key', scopes: ['contents:read'] });

    const mine = await request(app).get('/api/auth/api-keys');
    expect(mine.body.keys.map((k: { name: string }) => k.name)).toEqual(['user-key']);
  });

  it('その role で付けられるスコープの一覧を返す', async () => {
    // フロントに role の対応表を複製させないための情報源
    const forAdmin = await request(app).get('/api/auth/api-keys');
    expect(forAdmin.body.grantableScopes).toContain('admin');

    asUser();
    const forUser = await request(app).get('/api/auth/api-keys');
    expect(forUser.body.grantableScopes).not.toContain('admin');
    expect(forUser.body.grantableScopes).toContain('contents:read');
  });
});

describe('PATCH / DELETE /api/auth/api-keys/:id', () => {
  it('名前を変更できる', async () => {
    const created = await create({ name: 'old', scopes: ['contents:read'] });
    const res = await request(app)
      .patch(`/api/auth/api-keys/${created.body.key.id}`)
      .send({ name: 'new' });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('new');
  });

  it('失効できる', async () => {
    const created = await create({ name: 'k', scopes: ['contents:read'] });
    expect((await request(app).delete(`/api/auth/api-keys/${created.body.key.id}`)).status).toBe(
      200
    );
    const list = await request(app).get('/api/auth/api-keys');
    expect(list.body.keys).toHaveLength(0);
  });

  it('他人のキーは見つからない（404）', async () => {
    const created = await create({ name: 'admin-key', scopes: ['contents:read'] });
    asUser();
    // 403 ではなく 404。他人のキー ID の存在を漏らさない
    expect((await request(app).delete(`/api/auth/api-keys/${created.body.key.id}`)).status).toBe(
      404
    );
    expect(
      (await request(app).patch(`/api/auth/api-keys/${created.body.key.id}`).send({ name: 'x' }))
        .status
    ).toBe(404);
  });

  it('存在しない id は 404', async () => {
    expect((await request(app).delete('/api/auth/api-keys/nonexistent')).status).toBe(404);
  });
});

describe('認証ガード', () => {
  it('未認証では全操作が 401', async () => {
    // /api/auth はグローバル requireAuth の外なので、ルータ側の自前適用が
    // 外れると無認証で他人のキーを発行できる穴になる
    currentUser = null;
    expect((await request(app).get('/api/auth/api-keys')).status).toBe(401);
    expect((await create({ name: 'k', scopes: ['contents:read'] })).status).toBe(401);
    expect((await request(app).delete('/api/auth/api-keys/x')).status).toBe(401);
    expect((await request(app).patch('/api/auth/api-keys/x').send({ name: 'y' })).status).toBe(401);
  });
});
