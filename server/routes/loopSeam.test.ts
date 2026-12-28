// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import { execFileSync } from 'child_process';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { createDb } from '../helpers/prismaClient';
import { createLoopSeamRouter } from './loopSeam';
import { resolvedFfmpegPath } from '../helpers/video/ffmpegConfig';
import { stubAuth, ensureTestUser } from '../test/stubAuth';

// 専用 numbered DB（test268）
const db = createDb(`file:${path.resolve(__dirname, '../../prisma/test268.db')}`);

let tmpDataDir: string;
let app!: express.Express;
let audioId: number;
let silentId: number;
let trashedId: number;

function ff(args: string[]): void {
  execFileSync(
    resolvedFfmpegPath ?? 'ffmpeg',
    ['-hide_banner', '-loglevel', 'error', '-y', ...args],
    {
      stdio: 'ignore'
    }
  );
}

beforeAll(async () => {
  await ensureTestUser(db);
  tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loop_seam_test_'));
  const dir = path.join(tmpDataDir, 'v');
  fs.mkdirSync(dir, { recursive: true });
  // 10 秒・前半 5 秒 440Hz / 後半 5 秒 880Hz
  ff([
    '-f',
    'lavfi',
    '-i',
    'sine=f=440:d=5:r=48000',
    '-f',
    'lavfi',
    '-i',
    'sine=f=880:d=5:r=48000',
    '-filter_complex',
    '[0:a][1:a]concat=n=2:v=0:a=1[o]',
    '-map',
    '[o]',
    '-c:a',
    'aac',
    path.join(dir, 'a.m4a')
  ]);
  ff([
    '-f',
    'lavfi',
    '-i',
    'color=c=black:s=64x64:r=10:d=3',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    path.join(dir, 'silent.mp4')
  ]);
  for (const t of ['audio', 'video']) {
    await db.contentType.upsert({ where: { id: t }, create: { id: t, name: t }, update: {} });
  }
  const mk = async (title: string, type: string, fileName: string, deletedAt?: Date) => {
    const c = await db.content.create({
      data: { title, contentTypeId: type, path: 'v', deletedAt: deletedAt ?? null }
    });
    await db.contentFile.create({
      data: { contentId: c.id, fileIndex: 0, fileName, length: fileName === 'a.m4a' ? 10000 : 3000 }
    });
    return c.id;
  };
  audioId = await mk('__seam_audio__', 'audio', 'a.m4a');
  silentId = await mk('__seam_silent__', 'video', 'silent.mp4');
  trashedId = await mk('__seam_trash__', 'audio', 'a.m4a', new Date());

  app = express();
  app.use(stubAuth());
  app.use('/api', createLoopSeamRouter(db, tmpDataDir));
});

afterAll(async () => {
  await db.content
    .deleteMany({ where: { id: { in: [audioId, silentId, trashedId] } } })
    .catch(() => {});
  fs.rmSync(tmpDataDir, { recursive: true, force: true });
});

const url = (q: string, id = audioId): string => `/api/contents/${id}/loop-seam${q}`;

const binary = (res: request.Response, cb: (e: Error | null, b: Buffer) => void): void => {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};

/** PCM s16le 48kHz ステレオの WAV の秒数（data チャンクのサイズから） */
function wavSeconds(buf: Buffer): number {
  expect(buf.subarray(0, 4).toString()).toBe('RIFF');
  expect(buf.readUInt32LE(24)).toBe(48000);
  expect(buf.readUInt16LE(22)).toBe(2);
  expect(buf.readUInt16LE(34)).toBe(16);
  const dataPos = buf.indexOf(Buffer.from('data'));
  return buf.readUInt32LE(dataPos + 4) / (48000 * 4);
}

describe('GET /api/contents/:id/loop-seam', () => {
  it('B 直前 1 秒 + A 直後 1 秒の約 2 秒の WAV を private キャッシュで返す', async () => {
    const res = await request(app).get(url('?a=1000&b=8000')).buffer().parse(binary);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('audio/wav');
    expect(res.headers['cache-control']).toBe('private, max-age=3600');
    expect(wavSeconds(res.body as Buffer)).toBeGreaterThan(1.9);
    expect(wavSeconds(res.body as Buffer)).toBeLessThan(2.1);
  });

  it('区間が 1 秒より短いときは 2×(B−A) に縮める', async () => {
    const res = await request(app).get(url('?a=2000&b=2400')).buffer().parse(binary);
    expect(res.status).toBe(200);
    const s = wavSeconds(res.body as Buffer);
    expect(s).toBeGreaterThan(0.7);
    expect(s).toBeLessThan(0.9);
  });

  it('前半は B 側・後半は A 側の周波数（440Hz → 880Hz の継ぎ目）', async () => {
    // A=1s（440Hz）, B=9s（880Hz）→ 前半 880Hz・後半 440Hz。ゼロ交差数で周波数を見る
    const res = await request(app).get(url('?a=1000&b=9000')).buffer().parse(binary);
    const buf = res.body as Buffer;
    const pcm = buf.subarray(buf.indexOf(Buffer.from('data')) + 8);
    const crossings = (from: number, to: number): number => {
      let n = 0;
      let prev = pcm.readInt16LE(from * 4);
      for (let i = from + 1; i < to; i++) {
        const v = pcm.readInt16LE(i * 4);
        if (prev < 0 !== v < 0) n++;
        prev = v;
      }
      return n;
    };
    const first = crossings(4800, 43200); // 0.1〜0.9 秒
    const second = crossings(52800, 91200); // 1.1〜1.9 秒
    expect(first / 0.8 / 2).toBeGreaterThan(800);
    expect(second / 0.8 / 2).toBeLessThan(500);
  });

  it('不正な a/b は 400', async () => {
    for (const q of [
      '',
      '?a=1000',
      '?a=x&b=2000',
      '?a=2000&b=2000',
      '?a=3000&b=2000',
      '?a=0&b=99999',
      '?a=1&b=5&fileIndex=x'
    ]) {
      const res = await request(app).get(url(q));
      expect(res.status, q).toBe(400);
    }
  });

  it('音声ストリームが無い / 範囲外の audioIndex は 404', async () => {
    expect((await request(app).get(url('?a=0&b=2000', silentId))).status).toBe(404);
    expect((await request(app).get(url('?a=0&b=2000&audioIndex=3'))).status).toBe(404);
  });

  it('ゴミ箱・存在しない作品・存在しないファイルは 404', async () => {
    expect((await request(app).get(url('?a=0&b=2000', trashedId))).status).toBe(404);
    expect((await request(app).get(url('?a=0&b=2000', 999999))).status).toBe(404);
    expect((await request(app).get(url('?a=0&b=2000&fileIndex=5'))).status).toBe(404);
  });
});
