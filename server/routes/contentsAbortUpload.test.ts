// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { createContentsAbortUploadRouter } from './contentsAbortUpload';

let testDataDir: string;
let app: ReturnType<typeof express>;

beforeEach(() => {
  testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-abort-test-'));
  app = express();
  app.use(express.json());
  app.use('/api', createContentsAbortUploadRouter(testDataDir));
});

afterEach(async () => {
  await fs.promises.rm(testDataDir, { recursive: true, force: true });
});

describe('DELETE /api/contents/:id/abort-upload', () => {
  it('staging ディレクトリが存在する場合は削除して 200 を返す', async () => {
    const stagingDir = path.join(testDataDir, '.staging', '42');
    fs.mkdirSync(stagingDir, { recursive: true });
    fs.writeFileSync(path.join(stagingDir, 'dummy.bin'), 'data');

    const res = await request(app).delete('/api/contents/42/abort-upload');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(fs.existsSync(stagingDir)).toBe(false);
  });

  it('staging ディレクトリが存在しない場合も 200 を返す', async () => {
    const res = await request(app).delete('/api/contents/999/abort-upload');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('ID が数値でない場合は 400 を返す', async () => {
    const res = await request(app).delete('/api/contents/invalid/abort-upload');

    expect(res.status).toBe(400);
  });

  it('サブディレクトリ（スロット別）も含めてすべて削除する', async () => {
    const stagingDir = path.join(testDataDir, '.staging', '10');
    fs.mkdirSync(path.join(stagingDir, 'slot_0'), { recursive: true });
    fs.mkdirSync(path.join(stagingDir, 'slot_1'), { recursive: true });
    fs.writeFileSync(path.join(stagingDir, 'slot_0', 'a.zip'), 'data');

    const res = await request(app).delete('/api/contents/10/abort-upload');

    expect(res.status).toBe(200);
    expect(fs.existsSync(stagingDir)).toBe(false);
  });

  it('.tusd_uploads の該当 contentId の tusd チャンク + .info を削除する', async () => {
    const tusDir = path.join(testDataDir, '.tusd_uploads');
    fs.mkdirSync(tusDir, { recursive: true });
    const tusId = 'abc123';
    fs.writeFileSync(path.join(tusDir, tusId), 'chunk-data');
    fs.writeFileSync(
      path.join(tusDir, `${tusId}.info`),
      JSON.stringify({ ID: tusId, MetaData: { contentId: '42' } })
    );

    const res = await request(app).delete('/api/contents/42/abort-upload');

    expect(res.status).toBe(200);
    expect(fs.existsSync(path.join(tusDir, tusId))).toBe(false);
    expect(fs.existsSync(path.join(tusDir, `${tusId}.info`))).toBe(false);
  });

  it('別 contentId の tusd チャンクは残す', async () => {
    const tusDir = path.join(testDataDir, '.tusd_uploads');
    fs.mkdirSync(tusDir, { recursive: true });
    const mine = 'mine111';
    const other = 'other222';
    fs.writeFileSync(path.join(tusDir, mine), 'chunk');
    fs.writeFileSync(
      path.join(tusDir, `${mine}.info`),
      JSON.stringify({ ID: mine, MetaData: { contentId: '5' } })
    );
    fs.writeFileSync(path.join(tusDir, other), 'chunk');
    fs.writeFileSync(
      path.join(tusDir, `${other}.info`),
      JSON.stringify({ ID: other, MetaData: { contentId: '99' } })
    );

    const res = await request(app).delete('/api/contents/5/abort-upload');

    expect(res.status).toBe(200);
    expect(fs.existsSync(path.join(tusDir, mine))).toBe(false);
    expect(fs.existsSync(path.join(tusDir, `${mine}.info`))).toBe(false);
    expect(fs.existsSync(path.join(tusDir, other))).toBe(true);
    expect(fs.existsSync(path.join(tusDir, `${other}.info`))).toBe(true);
  });

  it('破損した .info はスキップして 200 を返す', async () => {
    const tusDir = path.join(testDataDir, '.tusd_uploads');
    fs.mkdirSync(tusDir, { recursive: true });
    fs.writeFileSync(path.join(tusDir, 'corrupt.info'), 'NOT_JSON');

    const res = await request(app).delete('/api/contents/42/abort-upload');

    expect(res.status).toBe(200);
    expect(fs.existsSync(path.join(tusDir, 'corrupt.info'))).toBe(true);
  });

  it('.tusd_uploads が存在しなくても 200 を返す', async () => {
    const res = await request(app).delete('/api/contents/42/abort-upload');
    expect(res.status).toBe(200);
  });
});
