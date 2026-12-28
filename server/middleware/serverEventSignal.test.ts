// @vitest-environment node
import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createServerEventSignal } from './serverEventSignal.js';

type Publish = (name: 'inbox', origin?: string | null) => void;

function makeApp(hub: { publish: Publish }, apiKey = false) {
  const app = express();
  if (apiKey) {
    app.use((req, _res, next) => {
      req.apiKey = { id: 'k1', scopes: [], via: 'header' };
      next();
    });
  }
  app.use('/api', createServerEventSignal(hub));
  const r = express.Router();
  r.post('/inbox/collected', (_req, res) => res.status(200).json({}));
  r.delete('/inbox/collected/1', (_req, res) => res.status(204).end());
  r.post('/inbox/attach', (_req, res) => res.status(400).json({}));
  r.post('/inbox/apply', (_req, res) => res.status(500).json({}));
  r.get('/inbox/counts', (_req, res) => res.json({}));
  r.post('/inbox/apply/plan', (_req, res) => res.json({}));
  r.put('/contents/1/progress', (_req, res) => res.json({}));
  app.use('/api', r);
  return app;
}

describe('createServerEventSignal', () => {
  it('2xx の書き込みで publish する（200・204、/api を外したパスで判定）', async () => {
    const publish = vi.fn<Publish>();
    const hub = { publish };
    const app = makeApp(hub);
    await request(app).post('/api/inbox/collected').send({}).expect(200);
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith('inbox', null);
    await request(app).delete('/api/inbox/collected/1').expect(204);
    expect(publish).toHaveBeenCalledTimes(2);
  });

  it('400・500・GET・除外・対象外の書き込みでは publish しない', async () => {
    const publish = vi.fn<Publish>();
    const hub = { publish };
    const app = makeApp(hub);
    await request(app).post('/api/inbox/attach').send({}).expect(400);
    await request(app).post('/api/inbox/apply').send({}).expect(500);
    await request(app).get('/api/inbox/counts').expect(200);
    await request(app).post('/api/inbox/apply/plan').send({}).expect(200);
    await request(app).put('/api/contents/1/progress').send({}).expect(200);
    expect(publish).not.toHaveBeenCalled();
  });

  describe('発信元（X-Client-Id）', () => {
    const ID = '123e4567-e89b-12d3-a456-426614174000';

    it('正しいヘッダーは id を渡す', async () => {
      const publish = vi.fn<Publish>();
      await request(makeApp({ publish }))
        .post('/api/inbox/collected')
        .set('X-Client-Id', ID)
        .send({})
        .expect(200);
      expect(publish).toHaveBeenCalledWith('inbox', ID);
    });

    it('不正な値は 400 にせず null を渡す', async () => {
      const publish = vi.fn<Publish>();
      await request(makeApp({ publish }))
        .post('/api/inbox/collected')
        .set('X-Client-Id', 'not-a-uuid')
        .send({})
        .expect(200);
      expect(publish).toHaveBeenCalledWith('inbox', null);
    });

    it('API キー経由は正しいヘッダーでも null', async () => {
      const publish = vi.fn<Publish>();
      await request(makeApp({ publish }, true))
        .post('/api/inbox/collected')
        .set('X-Client-Id', ID)
        .send({})
        .expect(200);
      expect(publish).toHaveBeenCalledWith('inbox', null);
    });
  });
});
