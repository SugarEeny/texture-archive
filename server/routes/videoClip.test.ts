// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { createDb } from '../helpers/prismaClient';
import { createVideoClipRouter } from './videoClip';
import { createVideoClipCache, type ClipRunner } from '../helpers/video/clipCache';
import { stubAuth, ensureTestUser } from '../test/stubAuth';

// 専用 numbered DB（test159）。このファイルは content を作成するのみで deleteMany はしないが、
// 専用 DB を割り当てる運用に合わせる（.claude/rules/testing.md）
const testDbPath = path.resolve(__dirname, '../../prisma/test159.db');
const db = createDb(`file:${testDbPath}`);

let tmpDataDir: string;
let app!: express.Express;
let contentId: number;
let runner!: ClipRunner;

const DURATION_MS = 90_000; // 90秒の動画という体（実ファイルはダミー。CLIP_MAX_SEC=60 超のテスト用）

beforeAll(async () => {
  await ensureTestUser(db);
  tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vid_clip_test_'));
  const contentDir = path.join(tmpDataDir, 'clip');
  fs.mkdirSync(contentDir, { recursive: true });
  // 実ファイルは中身を問わない（生成は runner を注入して代替するため、実 ffmpeg は起動しない）
  fs.writeFileSync(path.join(contentDir, 'v.mp4'), Buffer.alloc(1000, 1));

  await db.contentType.upsert({
    where: { id: 'video' },
    create: { id: 'video', name: '動画' },
    update: {}
  });
  const content = await db.content.create({
    data: { title: '__vid_clip_test__', contentTypeId: 'video', path: 'clip' }
  });
  contentId = content.id;
  await db.contentFile.create({
    data: { contentId, fileIndex: 0, fileName: 'v.mp4', length: DURATION_MS, frameRate: 30 }
  });

  // runner はダミーの mp4 バイト列を書くだけ（args は解析しない）
  runner = vi.fn(async (_args, outPath) => {
    // 位置が分かるよう、バイト値を位置 % 251 にする（断片の範囲配信の検証用）
    await fs.promises.writeFile(
      outPath,
      Buffer.from(Array.from({ length: 2048 }, (_, i) => i % 251))
    );
  });
  const clipCache = createVideoClipCache({
    dataDir: tmpDataDir,
    runner,
    // ダミーの mp4 は断片ではないので、検査は固定の目次で代替する
    inspect: async () => ({
      init: { offset: 0, size: 100 },
      parts: [
        { offset: 100, size: 50, startSec: 0 },
        { offset: 150, size: 60, startSec: 0.5 }
      ],
      periodSec: 1,
      mime: 'avc1.640028',
      hasBFrames: false
    })
  });

  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createVideoClipRouter(db, tmpDataDir, clipCache));
});

afterAll(async () => {
  if (contentId) await db.content.delete({ where: { id: contentId } }).catch(() => {});
  fs.rmSync(tmpDataDir, { recursive: true, force: true });
});

async function waitUntilReady(query: string): Promise<{ fileName: string }> {
  const deadline = Date.now() + 2000;
  while (Date.now() < deadline) {
    const res = await request(app).get(`/api/contents/${contentId}/video/clip${query}`);
    if (res.body.status === 'ready') return { fileName: res.body.fileName };
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('timeout waiting for ready');
}

describe('GET /api/contents/:id/video/clip', () => {
  it('不正な start/end は 400', async () => {
    const res1 = await request(app).get(
      `/api/contents/${contentId}/video/clip?start=abc&end=10000`
    );
    expect(res1.status).toBe(400);

    const res2 = await request(app).get(
      `/api/contents/${contentId}/video/clip?start=10000&end=10000`
    );
    expect(res2.status).toBe(400);

    const res3 = await request(app).get(`/api/contents/${contentId}/video/clip?start=5000`);
    expect(res3.status).toBe(400);
  });

  it('作品が無ければ 404', async () => {
    const res = await request(app).get(`/api/contents/999999/video/clip?start=0&end=1000`);
    expect(res.status).toBe(404);
  });

  it('ゴミ箱（deletedAt セット）は 404', async () => {
    await db.content.update({ where: { id: contentId }, data: { deletedAt: new Date() } });
    const res = await request(app).get(`/api/contents/${contentId}/video/clip?start=0&end=1000`);
    expect(res.status).toBe(404);
    await db.content.update({ where: { id: contentId }, data: { deletedAt: null } });
  });

  it('窓が長すぎる（CLIP_MAX_SEC 超）場合は unsupported', async () => {
    const res = await request(app).get(
      `/api/contents/${contentId}/video/clip?start=0&end=${DURATION_MS}`
    );
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('unsupported');
  });

  it('ready は目次（periodSec / mime / parts の startSec）を返す', async () => {
    const query = '?start=7000&end=15000';
    await waitUntilReady(query);
    const res = await request(app).get(`/api/contents/${contentId}/video/clip${query}`);
    expect(res.body).toMatchObject({
      status: 'ready',
      startMs: 7000,
      endMs: 15000,
      periodSec: 1,
      mime: 'video/mp4; codecs="avc1.640028"',
      parts: [{ startSec: 0 }, { startSec: 0.5 }]
    });
    expect(res.body.windowStartMs).toBeUndefined();
    // 内部の範囲（offset/size）は漏らさない
    expect(res.body.parts[0].offset).toBeUndefined();
  });

  it('初回 pending → 完了後 ready（startMs/endMs を返す）', async () => {
    const query = '?start=7000&end=15000';
    const first = await request(app).get(`/api/contents/${contentId}/video/clip${query}`);
    expect(first.status).toBe(200);
    expect(['pending', 'ready']).toContain(first.body.status);
    expect(first.body.startMs).toBe(7000); // 余白なし・30fps のコマ境界上
    expect(first.body.endMs).toBe(15000);

    const { fileName } = await waitUntilReady(query);
    expect(fileName).toMatch(/^\d+_0_7000_15000_a0_\d+_f3\.mp4$/);
  });
});

describe('GET /api/contents/:id/video/clip/file', () => {
  it('不正な name は 400', async () => {
    const res = await request(app).get(
      `/api/contents/${contentId}/video/clip/file?name=${encodeURIComponent('../../etc/passwd')}`
    );
    expect(res.status).toBe(400);
  });

  it('存在しない name は 404', async () => {
    const res = await request(app).get(
      `/api/contents/${contentId}/video/clip/file?name=nonexistent_0_0_1000_a0_x.mp4`
    );
    expect(res.status).toBe(404);
  });

  // 丸ごとの配信は MSE への置き換え（C11）で役目を終えて消した。断片ごとにしか返さない
  it('part を省くと 400（丸ごとは返さない）', async () => {
    const query = '?start=7000&end=15000';
    const { fileName } = await waitUntilReady(query);
    const res = await request(app).get(
      `/api/contents/${contentId}/video/clip/file?name=${encodeURIComponent(fileName)}`
    );
    expect(res.status).toBe(400);
  });

  describe('part 指定（断片ごとの配信）', () => {
    const fileUrl = (fileName: string, part: string) =>
      `/api/contents/${contentId}/video/clip/file?name=${encodeURIComponent(fileName)}&part=${part}`;
    const bytes = (from: number, size: number) =>
      Buffer.from(Array.from({ length: size }, (_, i) => (from + i) % 251));

    it('part=init は初期化部の範囲だけを 200 + immutable で返す', async () => {
      const { fileName } = await waitUntilReady('?start=7000&end=15000');
      const res = await request(app).get(fileUrl(fileName, 'init')).buffer().parse(binary);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('video/mp4');
      expect(res.headers['cache-control']).toBe('private, max-age=31536000, immutable');
      expect(res.body).toEqual(bytes(0, 100));
    });

    it('part=N は N 番目の断片の範囲だけを返す', async () => {
      const { fileName } = await waitUntilReady('?start=7000&end=15000');
      const res = await request(app).get(fileUrl(fileName, '1')).buffer().parse(binary);
      expect(res.status).toBe(200);
      expect(res.body).toEqual(bytes(150, 60));
    });

    it.each(['2', '-1', 'abc', '1.5', '', '01x'])('不正な part=%s は 400', async (part) => {
      const { fileName } = await waitUntilReady('?start=7000&end=15000');
      const res = await request(app).get(fileUrl(fileName, part));
      expect(res.status).toBe(400);
    });

    it('未生成の name は part 付きでも 404', async () => {
      const res = await request(app).get(fileUrl('nonexistent_0_0_1000_a0_x_f2.mp4', 'init'));
      expect(res.status).toBe(404);
    });
  });
});

function binary(res: request.Response, cb: (e: Error | null, b: Buffer) => void) {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
}
