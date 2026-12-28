// @vitest-environment node
/**
 * 記事 API のボディ上限の退行検知。
 *
 * 記事本文は日本語なら 1 文字 3 バイト（JSON の `\uXXXX` なら 6 バイト）なので、既定の
 * 100kb では本文の上限（`ARTICLE_BODY_MAX`）に届く前に 413 になる。実際の配線
 * （`mountJsonParsers`）をそのまま使って確かめる。
 */
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import express from 'express';
import { errorHandler } from '../middleware/errorHandler';
import {
  ARTICLE_JSON_LIMIT_BYTES,
  JSON_ESCAPE_BYTES_PER_CHAR,
  mountJsonParsers
} from '../helpers/jsonBodyParsers';
import { ARTICLE_BODY_MAX } from '../helpers/contentArticle/articleLimits';

function buildApp() {
  const app = express();
  mountJsonParsers(app);
  app.use(express.json()); // 既定 100kb（server/index.ts と同じく limit 未指定）
  const echo = (req: express.Request, res: express.Response) => {
    res.json({ size: (req.body as { body?: string }).body?.length ?? 0 });
  };
  app.put('/api/contents/:id/article', echo);
  app.post('/api/contents/:id/variants', echo);
  app.post('/api/contents', echo);
  app.put('/api/contents/:id', echo);
  app.post('/api/other', echo);
  app.use(errorHandler);
  return app;
}

/** 上限ちょうどの日本語の本文 */
const LONG_BODY = 'あ'.repeat(ARTICLE_BODY_MAX);

describe('記事 API のボディ上限', () => {
  it('紹介文を運ぶ作品の作成・更新の口にも届く', async () => {
    const app = buildApp();
    const created = await request(app).post('/api/contents').send({ body: LONG_BODY });
    const updated = await request(app).put('/api/contents/1').send({ body: LONG_BODY });
    expect(created.status).toBe(200);
    expect(updated.status).toBe(200);
  });

  it('記事ファイルの本文保存と子の記事の作成の口にも届く', async () => {
    const app = buildApp();
    const saved = await request(app).put('/api/contents/1/article').send({ body: LONG_BODY });
    const created = await request(app).post('/api/contents/1/variants').send({ body: LONG_BODY });
    expect(saved.status).toBe(200);
    expect(created.status).toBe(200);
  });

  it('他の API は既定の 100kb のまま', async () => {
    const res = await request(buildApp()).post('/api/other').send({ body: LONG_BODY });
    expect(res.status).toBe(413);
  });

  it('全文字を \\uXXXX で送っても上限に収まる大きさにしてある', () => {
    // 題名・URL などの他の欄の分として 64KiB を見込む
    expect(ARTICLE_BODY_MAX * JSON_ESCAPE_BYTES_PER_CHAR + 64 * 1024).toBeLessThanOrEqual(
      ARTICLE_JSON_LIMIT_BYTES
    );
  });
});
