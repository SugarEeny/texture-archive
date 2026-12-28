// @vitest-environment node
/**
 * PDF finalize: カバー上書きガードのテスト
 * - thumbnailPath 設定済みの content では finalize 後もカバーが保持される
 * - thumbnailPath 未設定の content では finalize で1ページ目が生成される
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createDb } from '../../helpers/prismaClient';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { createContentsFinalizeRouter } from './finalize';
import type { FinalizeEvent } from '../../helpers/finalizeStream';

/** NDJSON レスポンスから result イベントを取り出す */
function parseNdjsonResult(text: string): Extract<FinalizeEvent, { type: 'result' }> {
  const lines = text.split('\n').filter(Boolean);
  const last = JSON.parse(lines[lines.length - 1]) as FinalizeEvent;
  if (last.type !== 'result')
    throw new Error(`last line is not result: ${lines[lines.length - 1]}`);
  return last as Extract<FinalizeEvent, { type: 'result' }>;
}

const testDbPath = path.resolve(__dirname, '../../../prisma/test8.db');
const db = createDb(`file:${testDbPath}`);

const SAMPLE_PDF = path.resolve(__dirname, '../../test/fixtures/sample.pdf');

let testDataDir: string;
let app: ReturnType<typeof express>;

beforeEach(async () => {
  testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-finalize-pdf-cover-'));
  app = express();
  app.use(express.json());
  app.use('/api', createContentsFinalizeRouter(db, testDataDir));

  await db.contentFile.deleteMany();
  await db.imageMeta.deleteMany();
  await db.content.deleteMany();

  for (const [id, name] of [
    ['manga', '漫画'],
    ['cg', 'CG集']
  ] as const) {
    await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
  }
});

afterEach(async () => {
  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.content.deleteMany();
  await fs.promises.rm(testDataDir, { recursive: true, force: true });
});

/** staging にサンプル PDF を配置して finalize できる状態を作る */
async function setupPdfStaging(contentId: number): Promise<void> {
  const stagingDir = path.join(testDataDir, '.staging', String(contentId), 'slot_0');
  fs.mkdirSync(stagingDir, { recursive: true });
  fs.copyFileSync(SAMPLE_PDF, path.join(stagingDir, 'sample.pdf'));
}

describe('PDF finalize — カバー上書きガード', () => {
  it('thumbnailPath が設定済みの場合は finalize でカバーが上書きされない', async () => {
    const preSetThumb = 'contents/99/thumbnail.webp';
    const content = await db.content.create({
      data: {
        title: 'PDF テスト',
        contentTypeId: 'manga',
        thumbnailPath: preSetThumb
      }
    });

    await setupPdfStaging(content.id);

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ contentTypeId: 'manga', slots: [{ contentTypeId: 'manga' }] });

    expect(res.status).toBe(200);
    expect(parseNdjsonResult(res.text).success).toBe(true);

    const updated = await db.content.findUnique({ where: { id: content.id } });
    // finalize 前に設定済みのカバーが維持されていること
    expect(updated?.thumbnailPath).toBe(preSetThumb);
  });

  it('thumbnailPath が未設定の場合は finalize でカバーが生成される', async () => {
    const content = await db.content.create({
      data: {
        title: 'PDF テスト 未カバー',
        contentTypeId: 'manga',
        thumbnailPath: null
      }
    });

    await setupPdfStaging(content.id);

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ contentTypeId: 'manga', slots: [{ contentTypeId: 'manga' }] });

    expect(res.status).toBe(200);

    const updated = await db.content.findUnique({ where: { id: content.id } });
    // thumbnailPath が新規生成されていること
    expect(updated?.thumbnailPath).toBeTruthy();
    expect(updated?.thumbnailPath).not.toBe(null);
  });
});
