// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { errorHandler } from '../middleware/errorHandler';
import { createUploadPlainRouter } from './uploadPlain';
import { createUploadRouter } from './upload';
import http from 'http';
import type { AddressInfo } from 'net';
import { defaultAppSettings, writeAppSettings } from '../helpers/appSettings';

const GiB = 1024 * 1024 * 1024;
const MiB = 1024 * 1024;
// 実ディスクの statfs を叩かず、空きを固定値にする（upload.test.ts と同じ注入）
const plentyOfSpace = { getFreeBytes: async () => 100 * GiB };

let dataDir: string;
let app: express.Application;

beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-test-uploadplain-'));
  app = express();
  app.use('/api', createUploadPlainRouter(dataDir, plentyOfSpace));
  app.use(errorHandler);
});

afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('POST /api/upload-plain', () => {
  it('リクエストボディを .staging/{contentId}/slot_{slotIndex}/{filename} へ保存する', async () => {
    const payload = Buffer.from([0x00, 0x01, 0xff, 0xfe, 0x10, 0x20]);
    const res = await request(app)
      .post('/api/upload-plain')
      .query({ contentId: '42', slotIndex: '0', filename: 'video.mp4' })
      .set('Content-Type', 'application/octet-stream')
      .send(payload);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });

    const savedPath = path.join(dataDir, '.staging', '42', 'slot_0', 'video.mp4');
    expect(fs.existsSync(savedPath)).toBe(true);
    expect(fs.readFileSync(savedPath)).toEqual(payload);
  });

  it('contentId が数値でない場合は 400', async () => {
    const res = await request(app)
      .post('/api/upload-plain')
      .query({ contentId: 'abc', slotIndex: '0', filename: 'a.txt' })
      .send(Buffer.from('x'));
    expect(res.status).toBe(400);
  });

  it('slotIndex が数値でない場合は 400', async () => {
    const res = await request(app)
      .post('/api/upload-plain')
      .query({ contentId: '1', slotIndex: 'abc', filename: 'a.txt' })
      .send(Buffer.from('x'));
    expect(res.status).toBe(400);
  });

  it('filename が無い場合は 400', async () => {
    const res = await request(app)
      .post('/api/upload-plain')
      .query({ contentId: '1', slotIndex: '0' })
      .send(Buffer.from('x'));
    expect(res.status).toBe(400);
  });

  it('expectedSize が実際のバイト数と一致すれば 200', async () => {
    const payload = Buffer.from([0x01, 0x02, 0x03, 0x04]);
    const res = await request(app)
      .post('/api/upload-plain')
      .query({
        contentId: '10',
        slotIndex: '0',
        filename: 'ok.bin',
        expectedSize: String(payload.length)
      })
      .send(payload);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
    const savedPath = path.join(dataDir, '.staging', '10', 'slot_0', 'ok.bin');
    expect(fs.existsSync(savedPath)).toBe(true);
  });

  it('expectedSize が実際のバイト数と不一致なら 422 でファイルを削除する', async () => {
    const payload = Buffer.from([0x01, 0x02, 0x03, 0x04]);
    const res = await request(app)
      .post('/api/upload-plain')
      .query({
        contentId: '11',
        slotIndex: '0',
        filename: 'broken.bin',
        expectedSize: String(payload.length + 1)
      })
      .send(payload);

    expect(res.status).toBe(422);
    const savedPath = path.join(dataDir, '.staging', '11', 'slot_0', 'broken.bin');
    expect(fs.existsSync(savedPath)).toBe(false);
  });

  it('expectedSize が数値でない場合は 400', async () => {
    const res = await request(app)
      .post('/api/upload-plain')
      .query({ contentId: '12', slotIndex: '0', filename: 'a.txt', expectedSize: 'abc' })
      .send(Buffer.from('x'));
    expect(res.status).toBe(400);
  });

  it('filename のパストラバーサルはファイル名部分のみに剥がされる', async () => {
    const res = await request(app)
      .post('/api/upload-plain')
      .query({ contentId: '1', slotIndex: '0', filename: '../../evil.txt' })
      .send(Buffer.from('x'));

    expect(res.status).toBe(200);
    const savedPath = path.join(dataDir, '.staging', '1', 'slot_0', 'evil.txt');
    expect(fs.existsSync(savedPath)).toBe(true);
    // dataDir の外へは何も書かれない
    expect(fs.existsSync(path.join(os.tmpdir(), 'evil.txt'))).toBe(false);
  });
});

/** Content-Length を付けない（chunked の）要求を送る。supertest は本文から必ず Content-Length を付けるため */
async function postChunked(target: express.Application, query: string): Promise<number> {
  const server = http.createServer(target);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address() as AddressInfo;
    return await new Promise<number>((resolve, reject) => {
      const req = http.request(
        { host: '127.0.0.1', port, method: 'POST', path: `/api/upload-plain?${query}` },
        (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        }
      );
      req.on('error', reject);
      req.write(Buffer.from('x'));
      req.end();
    });
  } finally {
    server.close();
  }
}

/**
 * Content-Length だけを申告し、本文を送らずに応答を待つ。上限超えはサーバーが本文を読む前に
 * 断るので、supertest で本文を送ると書き込みの途中で接続を閉じられ、送る側が EPIPE で落ちることがあった
 */
async function postDeclaringLength(
  target: express.Application,
  query: string,
  length: number
): Promise<number> {
  const server = http.createServer(target);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address() as AddressInfo;
    return await new Promise<number>((resolve, reject) => {
      const req = http.request(
        {
          host: '127.0.0.1',
          port,
          method: 'POST',
          path: `/api/upload-plain?${query}`,
          headers: { 'Content-Length': String(length) }
        },
        (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
          // 本文を送らないまま待っている接続を閉じる
          req.destroy();
        }
      );
      req.on('error', reject);
      req.flushHeaders();
    });
  } finally {
    server.close();
  }
}

describe('POST /api/upload-plain の上限（TUS の作成と同じ 1 ファイルの上限・ディスクの空き）', () => {
  it('Content-Length が無いと 411 で保存しない（大きさを先に確かめられないため）', async () => {
    const status = await postChunked(app, 'contentId=20&slotIndex=0&filename=a.bin');

    expect(status).toBe(411);
    expect(fs.existsSync(path.join(dataDir, '.staging', '20'))).toBe(false);
  });

  it('1 ファイルの上限（settings.json の uploads.maxFileBytes）を超えると 413 で保存しない', async () => {
    await writeAppSettings(dataDir, {
      ...defaultAppSettings,
      uploads: { ...defaultAppSettings.uploads, maxFileBytes: MiB }
    });

    const status = await postDeclaringLength(
      app,
      'contentId=21&slotIndex=0&filename=big.bin',
      MiB + 1
    );

    expect(status).toBe(413);
    expect(fs.existsSync(path.join(dataDir, '.staging', '21'))).toBe(false);
  });

  it('ディスクの空きが予約を差し引いて足りなければ 507 で保存しない', async () => {
    const full = express();
    full.use('/api', createUploadPlainRouter(dataDir, { getFreeBytes: async () => 0 }));
    full.use(errorHandler);

    const res = await request(full)
      .post('/api/upload-plain')
      .query({ contentId: '22', slotIndex: '0', filename: 'a.bin' })
      .send(Buffer.from('x'));

    expect(res.status).toBe(507);
    expect(fs.existsSync(path.join(dataDir, '.staging', '22'))).toBe(false);
  });
});

// server/index.ts と同じ順（TUS ルーターが先）で同一 app に同時マウントした場合の回帰テスト。
// TUS の router.all('/upload/{*splat}') は greedy catch-all のため、パスが /upload/ 配下だと
// TUS に横取りされ Tus-Resumable ヘッダー無しで 412 Precondition Failed になっていた
// （単独マウントのテストでは検出できなかった実バグ）。
describe('POST /api/upload-plain（本番同様に TUS ルーターと同時マウント）', () => {
  it('TUS の /upload/{*splat} キャッチオールに横取りされず 200 で保存される', async () => {
    const prodOrderApp = express();
    prodOrderApp.use('/api', createUploadRouter('http://127.0.0.1:1', dataDir));
    prodOrderApp.use('/api', createUploadPlainRouter(dataDir, plentyOfSpace));
    prodOrderApp.use(errorHandler);

    const res = await request(prodOrderApp)
      .post('/api/upload-plain')
      .query({ contentId: '99', slotIndex: '0', filename: 'coexist.bin' })
      .send(Buffer.from([0x01, 0x02, 0x03]));

    expect(res.status).toBe(200);
    const savedPath = path.join(dataDir, '.staging', '99', 'slot_0', 'coexist.bin');
    expect(fs.existsSync(savedPath)).toBe(true);
  });
});
