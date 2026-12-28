// @vitest-environment node
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createApiScopeGuard } from './apiScopeGuard';
import { errorHandler } from './errorHandler';
import type { ApiScope } from '../helpers/apiScopes';

/**
 * `req.apiKey` の有無だけが分岐条件なので、認証は本物を通さず直接載せる
 * （このミドルウェアの関心はスコープ判定であって認証ではない）。
 */
function buildApp(apiKey: { scopes: ApiScope[] } | null) {
  const app = express();
  app.use(express.json());
  app.use('/api', (req, _res, next) => {
    req.user = { id: 'u1', username: 'u1', role: 'admin' };
    if (apiKey) req.apiKey = { id: 'k1', scopes: apiKey.scopes, via: 'header' };
    next();
  });
  app.use('/api', createApiScopeGuard());
  app.use('/api', (_req, res) => res.json({ ok: true }));
  app.use(errorHandler);
  return app;
}

describe('createApiScopeGuard', () => {
  it('Cookie セッション（apiKey 無し）は素通しする', async () => {
    // 既存 UI はフル権限のまま。ここで判定を掛けると全画面の挙動が変わる
    const app = buildApp(null);
    expect((await request(app).get('/api/contents')).status).toBe(200);
    expect((await request(app).delete('/api/contents/1')).status).toBe(200);
    // ルール表に無いパスすら Cookie なら通る（スコープ層の対象外）
    expect((await request(app).get('/api/no-such-endpoint')).status).toBe(200);
  });

  it('必要なスコープを持つキーは通す', async () => {
    const app = buildApp({ scopes: ['contents:read', 'files:read'] });
    expect((await request(app).get('/api/contents')).status).toBe(200);
    expect((await request(app).get('/api/contents/1/page/1')).status).toBe(200);
  });

  it('スコープが足りないキーは 403', async () => {
    // 作品情報は読めるが本編は読めないキー
    const app = buildApp({ scopes: ['contents:read'] });
    expect((await request(app).get('/api/contents')).status).toBe(200);

    const res = await request(app).get('/api/contents/1/page/1');
    expect(res.status).toBe(403);
    expect(res.body.error).toContain('files:read');
  });

  it('ルール表に無いパスは 403（fail-closed）', async () => {
    // 新エンドポイントの書き忘れが「誰でも通る穴」ではなく「使えない」側へ倒れる
    const app = buildApp({ scopes: ['contents:read', 'admin'] });
    expect((await request(app).get('/api/no-such-endpoint')).status).toBe(403);
  });

  it('role が admin でもスコープが無ければ 403', async () => {
    // 実効権限は「持ち主の role ∩ スコープ」。role 側だけで通ると交差が崩れる
    const app = buildApp({ scopes: ['contents:read'] });
    expect((await request(app).delete('/api/contents/1')).status).toBe(403);
    expect((await request(app).get('/api/users')).status).toBe(403);
  });
});
