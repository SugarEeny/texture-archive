// @vitest-environment node
/**
 * マスタ CSV のボディ配線（server/index.ts）の退行検知。
 *
 * 採録の投函（inboxBodyLimit.test.ts）と違い、**こちらは順序に依存しない**。
 * `express.json()` の既定 type は `application/json` なので、`text/csv` のボディを
 * 読みに行かないため。ここではその事実を対で固定し、代わりに
 * 「上限」と「Content-Type ガード」という本当の関心事を検証する。
 */
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import express from 'express';
import { errorHandler } from '../middleware/errorHandler';
import { MASTER_CSV_LIMITS } from '../helpers/masterCsv/dto';
import { HttpError } from '../helpers/HttpError';
import { mountJsonParsers } from '../helpers/jsonBodyParsers';

/** 既定の 100kb を超え、4mb には収まるボディ。1000 タグ規模の CSV と同じ桁 */
const BIG = `id,title\r\n${'1,あ\r\n'.repeat(70 * 1024)}`;

function buildApp(scopedFirst: boolean) {
  const app = express();
  const scoped = express.raw({
    type: ['text/csv', 'text/plain'],
    limit: MASTER_CSV_LIMITS.maxBodyBytes
  });
  if (scopedFirst) app.use('/api/master-csv', scoped);
  app.use(express.json()); // 既定 100kb（server/index.ts と同じく limit 未指定）
  if (!scopedFirst) app.use('/api/master-csv', scoped);
  app.post('/api/master-csv/tags/preview', (req, res) => {
    // 本番のルータと同じガード。Content-Type が無いと raw が素通しして body が undefined になる
    if (!Buffer.isBuffer(req.body)) {
      throw new HttpError(400, 'CSV は text/csv の本文として送ってください');
    }
    res.json({ size: req.body.byteLength });
  });
  app.use(errorHandler);
  return app;
}

const send = (app: express.Express, body: string | Buffer) =>
  request(app).post('/api/master-csv/tags/preview').set('Content-Type', 'text/csv').send(body);

describe('マスタ CSV のボディ配線', () => {
  it('100kb を超える CSV が全長でルータまで届く', async () => {
    const res = await send(buildApp(true), BIG);
    expect(res.status).toBe(200);
    expect(res.body.size).toBe(Buffer.byteLength(BIG, 'utf8'));
  });

  it('グローバルの express.json() より後ろに置いても効く（順序に依存しない）', async () => {
    // 採録（application/json）とはここが違う。json の既定 type と衝突しないため
    const res = await send(buildApp(false), BIG);
    expect(res.status).toBe(200);
    expect(res.body.size).toBe(Buffer.byteLength(BIG, 'utf8'));
  });

  it('上限を超えたら 413 を返す（500 に化けさせない）', async () => {
    const tooBig = Buffer.alloc(5 * 1024 * 1024, 0x61);
    const res = await send(buildApp(true), tooBig);
    expect(res.status).toBe(413);
  });

  it('Content-Type が無い POST は 400（body が undefined のまま入る）', async () => {
    const res = await request(buildApp(true)).post('/api/master-csv/tags/preview').send();
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/text\/csv/);
  });

  it('選んだ行の書き出しは、数万件の ID（100kb 超の JSON）でも届く', async () => {
    const app = express();
    mountJsonParsers(app);
    app.use(express.json());
    app.post('/api/master-csv/:kind/export', (req, res) => {
      res.json({ count: req.body.ids.length });
    });
    app.use(errorHandler);
    const ids = Array.from({ length: 50_000 }, (_, i) => 1_000_000 + i);
    const res = await request(app).post('/api/master-csv/tags/export').send({ ids });
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(50_000);
  });

  it('上限の宣言は 4mb', () => {
    expect(MASTER_CSV_LIMITS.maxBodyBytes).toBe('4mb');
  });
});
