// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { streamFile } from './streamFile';

let tmpDir: string;
let filePath: string;
let app!: express.Express;

beforeAll(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stream_test_'));
  filePath = path.join(tmpDir, 'sample.bin');
  // 内容が既知の 1000 バイトファイル（各バイト = index % 256）
  fs.writeFileSync(filePath, Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256)));
  app = express();
  app.get('/file', (req, res) => streamFile(req, res, filePath, 'application/test'));
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function binaryParser(r: NodeJS.ReadableStream, cb: (err: Error | null, body: Buffer) => void) {
  const chunks: Buffer[] = [];
  r.on('data', (c: Buffer) => chunks.push(Buffer.from(c)));
  r.on('end', () => cb(null, Buffer.concat(chunks)));
}

describe('streamFile', () => {
  it('Range 無しは 200 全体・指定 MIME・Content-Length', async () => {
    const res = await request(app).get('/file');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/test');
    expect(res.headers['content-length']).toBe('1000');
    expect(res.headers['accept-ranges']).toBe('bytes');
  });

  it('Range 指定で 206・Content-Range・部分内容を返す', async () => {
    const res = await request(app)
      .get('/file')
      .set('Range', 'bytes=10-19')
      .buffer(true)
      .parse(binaryParser as never);
    expect(res.status).toBe(206);
    expect(res.headers['content-range']).toBe('bytes 10-19/1000');
    expect(res.headers['content-length']).toBe('10');
    expect(res.body as Buffer).toEqual(Buffer.from(Array.from({ length: 10 }, (_, i) => 10 + i)));
  });

  it('サフィックス Range（bytes=-100）は末尾 100 バイトを返す', async () => {
    const res = await request(app).get('/file').set('Range', 'bytes=-100');
    expect(res.status).toBe(206);
    expect(res.headers['content-range']).toBe('bytes 900-999/1000');
  });

  it('満たせない Range は 200 全体にフォールバックする', async () => {
    const res = await request(app).get('/file').set('Range', 'bytes=5000-');
    expect(res.status).toBe(200);
    expect(res.headers['content-length']).toBe('1000');
  });
});
