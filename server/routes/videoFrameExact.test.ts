// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import { execFileSync } from 'child_process';
import path from 'path';
import os from 'os';
import fs from 'fs';
import sharp from 'sharp';
import { createDb } from '../helpers/prismaClient';
import { createVideoFrameExactRouter } from './videoFrameExact';
import { resolvedFfmpegPath } from '../helpers/video/ffmpegConfig';
import { stubAuth, ensureTestUser } from '../test/stubAuth';

// 専用 numbered DB（test267）
const db = createDb(`file:${path.resolve(__dirname, '../../prisma/test267.db')}`);

let tmpDataDir: string;
let app!: express.Express;
let contentId: number;
let trashedId: number;

beforeAll(async () => {
  await ensureTestUser(db);
  tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vid_exact_test_'));
  const dir = path.join(tmpDataDir, 'v');
  fs.mkdirSync(dir, { recursive: true });
  // 10fps・コマ N の輝度 = 30+12N
  execFileSync(
    resolvedFfmpegPath ?? 'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      "nullsrc=s=640x360:r=10,geq=lum='30+12*N':cb=128:cr=128",
      '-frames:v',
      '10',
      '-c:v',
      'libx264',
      '-bf',
      '0',
      '-pix_fmt',
      'yuv420p',
      path.join(dir, 'v.mp4')
    ],
    { stdio: 'ignore' }
  );
  await db.contentType.upsert({
    where: { id: 'video' },
    create: { id: 'video', name: '動画' },
    update: {}
  });
  const c = await db.content.create({
    data: { title: '__vid_exact__', contentTypeId: 'video', path: 'v' }
  });
  contentId = c.id;
  await db.contentFile.create({
    data: { contentId, fileIndex: 0, fileName: 'v.mp4', length: 1000, frameRate: 10 }
  });
  const trashed = await db.content.create({
    data: { title: '__vid_exact_trash__', contentTypeId: 'video', path: 'v', deletedAt: new Date() }
  });
  trashedId = trashed.id;
  await db.contentFile.create({
    data: { contentId: trashedId, fileIndex: 0, fileName: 'v.mp4', length: 1000, frameRate: 10 }
  });

  app = express();
  app.use(stubAuth());
  app.use('/api', createVideoFrameExactRouter(db, tmpDataDir));
});

afterAll(async () => {
  await db.content.deleteMany({ where: { id: { in: [contentId, trashedId] } } }).catch(() => {});
  fs.rmSync(tmpDataDir, { recursive: true, force: true });
});

const url = (q: string, id = contentId): string => `/api/contents/${id}/video/frame/exact${q}`;

async function frameNoOf(body: Buffer): Promise<number> {
  const { channels } = await sharp(body).stats();
  return Math.round(((channels[0].mean * 219) / 255 + 16 - 30) / 12);
}

describe('GET /api/contents/:id/video/frame/exact', () => {
  it('at: t に表示中のコマを image/jpeg・長辺 480・private キャッシュで返す', async () => {
    const res = await request(app).get(url('?t=250&side=at&v=abc')).buffer(true);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    expect(res.headers['cache-control']).toBe('private, max-age=86400');
    expect(await frameNoOf(res.body)).toBe(2);
    expect((await sharp(res.body).metadata()).width).toBe(480);
  });

  it('before: B の直前のコマを返す（fileIndex 指定も通る）', async () => {
    const res = await request(app).get(url('?fileIndex=0&t=300&side=before')).buffer(true);
    expect(res.status).toBe(200);
    expect(await frameNoOf(res.body)).toBe(2);
  });

  it('t=0 の before は 404（直前のコマが無い）', async () => {
    expect((await request(app).get(url('?t=0&side=before'))).status).toBe(404);
  });

  it('不正な t / side / fileIndex は 400', async () => {
    expect((await request(app).get(url('?t=abc&side=at'))).status).toBe(400);
    expect((await request(app).get(url('?t=-5&side=at'))).status).toBe(400);
    expect((await request(app).get(url('?side=at'))).status).toBe(400);
    expect((await request(app).get(url('?t=100&side=after'))).status).toBe(400);
    expect((await request(app).get(url('?t=100'))).status).toBe(400);
    expect((await request(app).get(url('?t=100&side=at&fileIndex=x'))).status).toBe(400);
  });

  it('ゴミ箱・存在しない作品・存在しないファイルは 404', async () => {
    expect((await request(app).get(url('?t=100&side=at', trashedId))).status).toBe(404);
    expect((await request(app).get(url('?t=100&side=at', 99999999))).status).toBe(404);
    expect((await request(app).get(url('?t=100&side=at&fileIndex=5'))).status).toBe(404);
  });

  it('尺を超える t は 404（コマが無い）で一時ファイルを残さない', async () => {
    const count = (): number =>
      fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('ta-exact-frame-')).length;
    const before = count();
    const res = await request(app).get(url('?t=900000&side=at'));
    expect(res.status).toBe(404);
    expect(count()).toBe(before);
  });
});
