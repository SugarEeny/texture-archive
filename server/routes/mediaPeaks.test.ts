// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import { execFileSync } from 'child_process';
import ffmpegPath from 'ffmpeg-static';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { createDb } from '../helpers/prismaClient';
import { createMediaPeaksRouter } from './mediaPeaks';
import { createPeaksCache, peaksFileName } from '../helpers/audio/peaks/peaksCache';
import { decodePeaks } from '../helpers/audio/peaks/peaksFormat';
import { stubAuth, ensureTestUser } from '../test/stubAuth';
import { PEAKS_WINDOW_MAX_BUCKETS, PEAKS_WINDOW_MAX_SEC } from '../../src/types/waveform';

// 専用 numbered DB（test266）
const db = createDb(`file:${path.resolve(__dirname, '../../prisma/test266.db')}`);

let tmpDataDir: string;
let app!: express.Express;
let audioId: number;
let silentVideoId: number;

const ff = (args: string[]) =>
  execFileSync(ffmpegPath as string, ['-y', ...args], { stdio: 'ignore' });

beforeAll(async () => {
  await ensureTestUser(db);
  tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'peaks_route_test_'));
  fs.mkdirSync(path.join(tmpDataDir, 'a'), { recursive: true });
  fs.mkdirSync(path.join(tmpDataDir, 'v'), { recursive: true });
  // 3 秒の 440Hz。lavfi sine の振幅は約 1/8（Int8 で 15 前後）なので無音との区別だけ見る
  ff(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', path.join(tmpDataDir, 'a', 's.wav')]);
  // 音声ストリームの無い動画
  ff([
    '-f',
    'lavfi',
    '-i',
    'color=c=black:s=64x64:d=1',
    '-an',
    path.join(tmpDataDir, 'v', 'n.mp4')
  ]);

  for (const t of [
    { id: 'audio', name: 'オーディオ' },
    { id: 'video', name: '動画' }
  ])
    await db.contentType.upsert({ where: { id: t.id }, create: t, update: {} });
  const a = await db.content.create({
    data: { title: '__peaks_a__', contentTypeId: 'audio', path: 'a' }
  });
  audioId = a.id;
  await db.contentFile.create({
    data: { contentId: audioId, fileIndex: 0, fileName: 's.wav', length: 3000 }
  });
  const v = await db.content.create({
    data: { title: '__peaks_v__', contentTypeId: 'video', path: 'v' }
  });
  silentVideoId = v.id;
  await db.contentFile.create({
    data: { contentId: silentVideoId, fileIndex: 0, fileName: 'n.mp4', length: 1000 }
  });

  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use(
    '/api',
    createMediaPeaksRouter(db, tmpDataDir, createPeaksCache({ dataDir: tmpDataDir }))
  );
});

afterAll(async () => {
  await db.content.deleteMany({ where: { id: { in: [audioId, silentVideoId] } } }).catch(() => {});
  fs.rmSync(tmpDataDir, { recursive: true, force: true });
});

async function waitReady(): Promise<{ name: string; count: number; bucketSec: number }> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const res = await request(app).get(`/api/contents/${audioId}/peaks`);
    if (res.body.status === 'ready') return res.body;
    expect(res.body.status).toBe('pending');
    expect(res.body.retryAfterMs).toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('timeout');
}

describe('GET /api/contents/:id/peaks', () => {
  it('実 ffmpeg で ready まで進み、バイナリが取れる（約 3 秒 = 300 区間）', async () => {
    const ready = await waitReady();
    expect(ready.bucketSec).toBeCloseTo(0.01);
    expect(ready.count).toBeGreaterThanOrEqual(299);
    expect(ready.count).toBeLessThanOrEqual(301);
    const res = await request(app)
      .get(`/api/contents/${audioId}/peaks/file?name=${ready.name}`)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toContain('immutable');
    const d = decodePeaks(res.body as Buffer);
    expect(d.count).toBe(ready.count);
    expect(Math.max(...d.data)).toBeGreaterThan(10);
  });

  it('音声ストリームの無い動画は unsupported', async () => {
    const res = await request(app).get(`/api/contents/${silentVideoId}/peaks`);
    expect(res.body).toEqual({ status: 'unsupported' });
  });

  it('範囲外の audioIndex は unsupported', async () => {
    const res = await request(app).get(`/api/contents/${audioId}/peaks?audioIndex=3`);
    expect(res.body.status).toBe('unsupported');
  });

  it('不正な fileIndex は 400・不存在 / 不存在 fileIndex は 404', async () => {
    expect((await request(app).get(`/api/contents/${audioId}/peaks?fileIndex=x`)).status).toBe(400);
    expect((await request(app).get(`/api/contents/999999/peaks`)).status).toBe(404);
    expect((await request(app).get(`/api/contents/${audioId}/peaks?fileIndex=9`)).status).toBe(404);
  });

  it('ゴミ箱は 404', async () => {
    await db.content.update({ where: { id: audioId }, data: { deletedAt: new Date() } });
    const res = await request(app).get(`/api/contents/${audioId}/peaks`);
    await db.content.update({ where: { id: audioId }, data: { deletedAt: null } });
    expect(res.status).toBe(404);
  });
});

describe('GET /api/contents/:id/peaks（ready 済み）', () => {
  it('キャッシュに生成済みがあれば ffprobe を走らせず ready を返す', async () => {
    await waitReady();
    const probe = vi.fn(async () => 1);
    const app2 = express();
    app2.use(stubAuth());
    // 同じ dataDir のキャッシュ = 生成済みファイルを共有する
    app2.use(
      '/api',
      createMediaPeaksRouter(db, tmpDataDir, createPeaksCache({ dataDir: tmpDataDir }), probe)
    );
    const res = await request(app2).get(`/api/contents/${audioId}/peaks`);
    expect(res.body.status).toBe('ready');
    expect(probe).not.toHaveBeenCalled();
  });
});

describe('GET /api/contents/:id/peaks/file', () => {
  it.each(['../../etc/passwd', 'x.peaks', '', `${999}_0_a0_1.peaks`])(
    '不正な name は 400: %s',
    async (name) => {
      const res = await request(app).get(
        `/api/contents/${audioId}/peaks/file?name=${encodeURIComponent(name)}`
      );
      expect(res.status).toBe(400);
    }
  );

  it('未生成の正しい形の name は 404', async () => {
    const name = peaksFileName({ contentId: audioId, fileIndex: 0, audioIndex: 0, updatedAtMs: 1 });
    const res = await request(app).get(`/api/contents/${audioId}/peaks/file?name=${name}`);
    expect(res.status).toBe(404);
  });
});

describe('GET /api/contents/:id/peaks/window', () => {
  const url = (q: string) => `/api/contents/${audioId}/peaks/window?${q}`;
  const bin = (r: request.Test) =>
    r.buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });

  it('窓の peaks を n 区間で返す', async () => {
    const res = await bin(request(app).get(url('start=0.5&end=1.5&n=100')));
    expect(res.status).toBe(200);
    const d = decodePeaks(res.body as Buffer);
    expect(d.count).toBe(100);
    expect(d.bucketMicros).toBe(10_000);
    expect(d.durationMs).toBe(1000);
    expect(Math.max(...d.data)).toBeGreaterThan(10);
  });

  it.each([
    'start=0&end=1',
    'start=2&end=1&n=10',
    `start=0&end=${PEAKS_WINDOW_MAX_SEC + 1}&n=10`,
    `start=0&end=1&n=${PEAKS_WINDOW_MAX_BUCKETS + 1}`,
    'start=a&end=1&n=10'
  ])('不正な引数は 400: %s', async (q) => {
    expect((await request(app).get(url(q))).status).toBe(400);
  });

  it('音声の無い動画は 404', async () => {
    const res = await request(app).get(
      `/api/contents/${silentVideoId}/peaks/window?start=0&end=1&n=10`
    );
    expect(res.status).toBe(404);
  });
});
