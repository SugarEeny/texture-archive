// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { errorHandler } from './errorHandler';
import { HttpError } from '../helpers/HttpError';

function createApp(throwFn: () => never) {
  const app = express();
  app.get('/test', (_req, _res, next) => {
    try {
      throwFn();
    } catch (e) {
      next(e);
    }
  });
  app.use(errorHandler);
  return app;
}

/** body-parser を本物で通す。err.type を手で作らないと検証できない部分を潰すため */
function createJsonApp(limit: string) {
  const app = express();
  app.use(express.json({ limit }));
  app.post('/echo', (_req, res) => res.json({ ok: true }));
  app.use(errorHandler);
  return app;
}

describe('errorHandler', () => {
  it('HttpError → 指定 status と error body', async () => {
    const app = createApp(() => {
      throw new HttpError(404, 'リソースが見つかりません');
    });
    const res = await request(app).get('/test');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'リソースが見つかりません' });
  });

  it('HttpError.extra → body に展開される', async () => {
    const app = createApp(() => {
      throw new HttpError(409, '使用中', { usageCount: 5 });
    });
    const res = await request(app).get('/test');
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: '使用中', usageCount: 5 });
  });

  it('通常 Error → 500 + Internal server error', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = createApp(() => {
      throw new Error('unexpected');
    });
    const res = await request(app).get('/test');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Internal server error' });
    consoleSpy.mockRestore();
  });

  it('通常 Error → console.error が呼ばれる', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = createApp(() => {
      throw new Error('unexpected');
    });
    await request(app).get('/test');
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it('entity.parse.failed → 400 + Invalid JSON', async () => {
    const app = createApp(() => {
      throw Object.assign(new Error('Unexpected token'), { type: 'entity.parse.failed' });
    });
    const res = await request(app).get('/test');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid JSON' });
  });

  it('entity.too.large → 413 + 日本語メッセージ', async () => {
    const app = createApp(() => {
      throw Object.assign(new Error('request entity too large'), { type: 'entity.too.large' });
    });
    const res = await request(app).get('/test');
    expect(res.status).toBe(413);
    expect(res.body).toEqual({ error: 'リクエストのデータサイズが大きすぎます' });
  });

  it('entity.too.large → console.error は呼ばれない', async () => {
    // クライアント起因の 4xx。サーバのエラーログに出すと本物の障害が埋もれる
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = createApp(() => {
      throw Object.assign(new Error('request entity too large'), { type: 'entity.too.large' });
    });
    await request(app).get('/test');
    expect(consoleSpy).not.toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it('express.json の limit 超過が実際に 413 になる（結合）', async () => {
    // err.type をモックすると「body-parser が本当にその type を投げるか」を検証できない
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = createJsonApp('1kb');
    const res = await request(app)
      .post('/echo')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ data: 'x'.repeat(5000) }));
    expect(res.status).toBe(413);
    expect(res.body).toEqual({ error: 'リクエストのデータサイズが大きすぎます' });
    expect(consoleSpy).not.toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it('limit 内の JSON はそのまま通る（結合）', async () => {
    const app = createJsonApp('1kb');
    const res = await request(app)
      .post('/echo')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ data: 'x' }));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it('壊れた JSON が実際に 400 になる（結合）', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = createJsonApp('1kb');
    const res = await request(app)
      .post('/echo')
      .set('Content-Type', 'application/json')
      .send('{ broken');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid JSON' });
    expect(consoleSpy).not.toHaveBeenCalled();
    consoleSpy.mockRestore();
  });
});
