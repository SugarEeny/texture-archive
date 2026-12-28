// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import { execFileSync } from 'child_process';
import ffmpegPath from 'ffmpeg-static';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { createDb } from '../../helpers/prismaClient';
import { createContentsThumbnailFromFrameRouter } from './thumbnailFromFrame';

const testDbPath = path.resolve(__dirname, '../../../prisma/test.db');
const db = createDb(`file:${testDbPath}`);

let tmpDataDir: string;
let app: express.Express;
let contentId: number;

beforeAll(async () => {
  tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frame_thumb_test_'));
  const clipDir = path.join(tmpDataDir, 'clip');
  fs.mkdirSync(clipDir, { recursive: true });
  const mp4 = path.join(clipDir, 'v.mp4');
  // テスト用 1 秒映像を生成（音声なし）
  execFileSync(
    ffmpegPath as string,
    [
      '-f',
      'lavfi',
      '-i',
      'testsrc=duration=1:size=320x240:rate=30',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-an',
      '-y',
      mp4
    ],
    { stdio: 'ignore' }
  );

  const content = await db.content.create({
    data: { title: '__frame_thumb_test__', contentTypeId: 'video', path: 'clip' }
  });
  contentId = content.id;
  await db.contentFile.create({
    data: { contentId, fileIndex: 0, fileName: 'v.mp4', length: 1000, frameRate: 30 }
  });

  app = express();
  app.use(express.json());
  app.use('/api', createContentsThumbnailFromFrameRouter(db, tmpDataDir));
});

afterAll(async () => {
  if (contentId) {
    await db.content.delete({ where: { id: contentId } }).catch(() => {});
  }
  fs.rmSync(tmpDataDir, { recursive: true, force: true });
});

describe('POST /api/contents/:id/thumbnail/from-frame', () => {
  it('有効な fileIndex=0, ms=500 で thumbnail.webp を生成し thumbnailUrl を返す', async () => {
    const res = await request(app)
      .post(`/api/contents/${contentId}/thumbnail/from-frame`)
      .send({ fileIndex: 0, ms: 500 });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.thumbnailUrl).toBe(`/api/media/${contentId}/thumbnail`);
    // 実ファイルの生成を確認（サムネは .meta/ サブフォルダに保存される）
    const contentPath = path.join(tmpDataDir, 'clip');
    expect(fs.existsSync(path.join(contentPath, '.meta', 'thumbnail.webp'))).toBe(true);
  });

  it('保存後に DB の thumbnailPath が更新される', async () => {
    await request(app)
      .post(`/api/contents/${contentId}/thumbnail/from-frame`)
      .send({ fileIndex: 0, ms: 100 });
    const updated = await db.content.findUnique({ where: { id: contentId } });
    expect(updated?.thumbnailPath).toBeTruthy();
    expect(updated?.thumbnailPath).toContain('thumbnail.webp');
  });

  it('存在しないコンテンツは 404', async () => {
    const res = await request(app)
      .post('/api/contents/99999/thumbnail/from-frame')
      .send({ fileIndex: 0, ms: 500 });
    expect(res.status).toBe(404);
  });

  it('video 以外の contentType は 400', async () => {
    await db.contentType.upsert({
      where: { id: 'manga' },
      create: { id: 'manga', name: '漫画' },
      update: {}
    });
    const manga = await db.content.create({
      data: { title: '__manga_frame_test__', contentTypeId: 'manga', path: 'clip' }
    });
    const res = await request(app)
      .post(`/api/contents/${manga.id}/thumbnail/from-frame`)
      .send({ fileIndex: 0, ms: 500 });
    expect(res.status).toBe(400);
    await db.content.delete({ where: { id: manga.id } });
  });

  it('fileIndex が負の値は 400', async () => {
    const res = await request(app)
      .post(`/api/contents/${contentId}/thumbnail/from-frame`)
      .send({ fileIndex: -1, ms: 500 });
    expect(res.status).toBe(400);
  });

  it('ms が負の値は 400', async () => {
    const res = await request(app)
      .post(`/api/contents/${contentId}/thumbnail/from-frame`)
      .send({ fileIndex: 0, ms: -1 });
    expect(res.status).toBe(400);
  });

  it('ms が文字列は 400', async () => {
    const res = await request(app)
      .post(`/api/contents/${contentId}/thumbnail/from-frame`)
      .send({ fileIndex: 0, ms: 'abc' });
    expect(res.status).toBe(400);
  });
});
