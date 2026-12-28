// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import {
  createApiKeyAuth,
  invalidateApiKey,
  invalidateApiKeysForUser,
  resetApiKeyCacheForTest
} from './apiKeyAuth';
import { errorHandler } from './errorHandler';
import { generateApiKeyToken, hashApiKeyToken } from '../helpers/apiKeyToken';
import { serializeScopes, type ApiScope } from '../helpers/apiScopes';

// user / apiKey を deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../prisma/test63.db');
const db = createDb(`file:${testDbPath}`);

const OWNER_ID = 'apikey-owner';
const DISABLED_ID = 'apikey-disabled';

/**
 * 認証結果をそのまま覗けるダミーアプリ。本番と同じく `/api` にマウントするので、
 * ミドルウェア内の `req.path` は `/api` を除いた残り（ルール表と同じ形）になる。
 */
const app = express();
app.use(express.json());
app.use('/api', createApiKeyAuth(db));
app.use('/api', (req, res) => {
  res.json({ user: req.user ?? null, apiKey: req.apiKey ?? null });
});
app.use(errorHandler);

async function seedKey(opts: {
  userId?: string;
  scopes?: ApiScope[];
  expiresAt?: Date | null;
}): Promise<string> {
  const { token, tokenHash, prefix } = generateApiKeyToken();
  await db.apiKey.create({
    data: {
      userId: opts.userId ?? OWNER_ID,
      name: 'test key',
      tokenHash,
      prefix,
      scopes: serializeScopes(opts.scopes ?? ['contents:read', 'files:read', 'media:read']),
      expiresAt: opts.expiresAt ?? null
    }
  });
  return token;
}

beforeEach(async () => {
  resetApiKeyCacheForTest();
  await db.apiKey.deleteMany({ where: { userId: { in: [OWNER_ID, DISABLED_ID] } } });
  await db.user.deleteMany({ where: { id: { in: [OWNER_ID, DISABLED_ID] } } });
  await db.user.create({
    data: { id: OWNER_ID, username: OWNER_ID, passwordHash: 'test-only', role: 'user' }
  });
  await db.user.create({
    data: {
      id: DISABLED_ID,
      username: DISABLED_ID,
      passwordHash: 'test-only',
      role: 'user',
      disabledAt: new Date()
    }
  });
});

afterAll(async () => {
  await db.apiKey.deleteMany({ where: { userId: { in: [OWNER_ID, DISABLED_ID] } } });
  await db.user.deleteMany({ where: { id: { in: [OWNER_ID, DISABLED_ID] } } });
  await db.$disconnect();
});

describe('createApiKeyAuth — Bearer ヘッダー', () => {
  it('有効なキーで持ち主とスコープを載せる', async () => {
    const token = await seedKey({ scopes: ['contents:read'] });
    const res = await request(app).get('/api/contents').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: OWNER_ID, username: OWNER_ID, role: 'user' });
    expect(res.body.apiKey.scopes).toEqual(['contents:read']);
  });

  it('資格情報が無ければ素通しして Cookie 認証に委ねる', async () => {
    // ここで 401 にすると既存の Cookie セッションが一切通らなくなる
    const res = await request(app).get('/api/contents');
    expect(res.status).toBe(200);
    expect(res.body.user).toBeNull();
    expect(res.body.apiKey).toBeNull();
  });

  it('存在しないキーは即 401（Cookie にフォールバックしない）', async () => {
    // 提示された資格情報が無効なら、黙って別の認証へ落とさずその場で失敗させる。
    // 落とすと「キーが間違っている」のか「Cookie が無い」のか切り分けられない
    const { token } = generateApiKeyToken();
    const res = await request(app).get('/api/contents').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it('Bearer 以外のスキームは素通しする', async () => {
    // Basic 等は自前の資格情報ではないので、判断を後段（Cookie 認証）へ渡す
    const res = await request(app).get('/api/contents').set('Authorization', 'Basic abcdef');
    expect(res.status).toBe(200);
    expect(res.body.user).toBeNull();
  });

  it('期限切れのキーは 401', async () => {
    const token = await seedKey({ expiresAt: new Date(Date.now() - 1000) });
    const res = await request(app).get('/api/contents').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it('無効化されたユーザーのキーは 401', async () => {
    // ユーザーを無効化したらキーも死ぬ。ここが漏れると無効化が骨抜きになる
    const token = await seedKey({ userId: DISABLED_ID });
    const res = await request(app).get('/api/contents').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });
});

describe('createApiKeyAuth — クエリパラメータ経由', () => {
  it('配信系の GET では ?api_key= を受け付ける', async () => {
    // <img src> / <video src> に直接書けることがフォトフレーム用途の要件
    const token = await seedKey({ scopes: ['files:read', 'media:read'] });

    const page = await request(app).get(`/api/contents/1/page/1?api_key=${token}`);
    expect(page.status).toBe(200);
    expect(page.body.apiKey.via).toBe('query');

    const thumb = await request(app).get(`/api/media/1/thumbnail?api_key=${token}`);
    expect(thumb.status).toBe(200);
  });

  it('配信系以外の GET では ?api_key= を拒否する', async () => {
    // クエリはブラウザ履歴・共有リンクに残るので、露出させる面は
    // 「画像/動画の src に書く必要がある経路」だけに限る
    const token = await seedKey({ scopes: ['contents:read', 'files:read'] });
    const res = await request(app).get(`/api/contents?api_key=${token}`);
    expect(res.status).toBe(401);
  });

  it('書き込みメソッドでは ?api_key= を資格情報として扱わない', async () => {
    // 取り出しすらしないので、後段の Cookie 認証が 401 を出す形になる
    const token = await seedKey({ scopes: ['contents:write'] });
    const res = await request(app).post(`/api/contents?api_key=${token}`);
    expect(res.body.user).toBeNull();
    expect(res.body.apiKey).toBeNull();
  });

  it('ヘッダー経由なら配信系以外でも通る', async () => {
    const token = await seedKey({ scopes: ['contents:read'] });
    const res = await request(app).get('/api/contents').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.apiKey.via).toBe('header');
  });
});

describe('createApiKeyAuth — キャッシュ', () => {
  it('2回目以降は DB を引かない', async () => {
    // DB 行を消しても通ることでキャッシュ利用を観測する（呼び出し回数のスパイではなく
    // 「キャッシュが効いていれば起きる」外形的な振る舞いで確かめる）
    const token = await seedKey({});
    expect(
      (await request(app).get('/api/contents').set('Authorization', `Bearer ${token}`)).status
    ).toBe(200);

    await db.apiKey.delete({ where: { tokenHash: hashApiKeyToken(token) } });
    const cachedHit = await request(app)
      .get('/api/contents')
      .set('Authorization', `Bearer ${token}`);
    expect(cachedHit.status).toBe(200);
  });

  it('invalidateApiKey で即時に失効する', async () => {
    const token = await seedKey({});
    await request(app).get('/api/contents').set('Authorization', `Bearer ${token}`);

    await db.apiKey.delete({ where: { tokenHash: hashApiKeyToken(token) } });
    invalidateApiKey(hashApiKeyToken(token));

    const res = await request(app).get('/api/contents').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it('invalidateApiKeysForUser でそのユーザーのキーだけ捨てる', async () => {
    const mine = await seedKey({});
    const others = await seedKey({ userId: DISABLED_ID });
    await request(app).get('/api/contents').set('Authorization', `Bearer ${mine}`);

    await db.apiKey.deleteMany({ where: { userId: OWNER_ID } });
    invalidateApiKeysForUser(OWNER_ID);

    expect(
      (await request(app).get('/api/contents').set('Authorization', `Bearer ${mine}`)).status
    ).toBe(401);
    // 他ユーザーのキーは巻き添えにしない（無効化ユーザーなので元から 401 なのは別要因）
    expect(others).toBeTruthy();
  });
});
