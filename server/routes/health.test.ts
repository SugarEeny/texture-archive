// @vitest-environment node
import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createHealthRouter } from './health';

// Docker の HEALTHCHECK は Cookie を持たないので、認証ガードより前にマウントされる前提
function createApp() {
  const app = express();
  app.use('/api', createHealthRouter());
  app.use('/api', (_req, res) => {
    res.status(401).json({ error: 'unauthorized' });
  });
  return app;
}

describe('GET /api/health', () => {
  it('ログイン無しで 200 と ok だけを返す', async () => {
    const res = await request(createApp()).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  // 認証の外にある口なので、他の /api を素通しで開けていないことを確かめる
  it('他の /api のパスは後段の認証へ流す', async () => {
    const res = await request(createApp()).get('/api/master-data');
    expect(res.status).toBe(401);
  });

  it('GET 以外は受けない', async () => {
    const res = await request(createApp()).post('/api/health');
    expect(res.status).toBe(401);
  });
});
