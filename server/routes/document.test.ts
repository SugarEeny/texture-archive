// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { createDb } from '../helpers/prismaClient';
import { createDocumentRouter } from './document';
import { documentMimeType } from '../helpers/document/documentSource';

const testDbPath = path.resolve(__dirname, '../../prisma/test.db');
const db = createDb(`file:${testDbPath}`);

// 本文フィクスチャ（Range 検証のため 100 バイト以上にする）
const BODY_TEXT = 'これはテスト用の小説本文です。'.repeat(20);

let tmpDataDir: string;
let app!: express.Express;
let contentId: number;

beforeAll(async () => {
  tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'doc_test_'));
  const novelDir = path.join(tmpDataDir, 'novel1');
  fs.mkdirSync(novelDir, { recursive: true });
  fs.writeFileSync(path.join(novelDir, '01 本文.txt'), BODY_TEXT, 'utf8');

  await db.contentType.upsert({
    where: { id: 'novel' },
    create: { id: 'novel', name: '小説' },
    update: {}
  });
  const content = await db.content.create({
    data: { title: '__doc_test__', contentTypeId: 'novel', path: 'novel1' }
  });
  contentId = content.id;
  await db.contentFile.create({
    data: { contentId, fileIndex: 0, fileName: '01 本文.txt', length: null }
  });

  app = express();
  app.use(express.json());
  app.use('/api', createDocumentRouter(db, tmpDataDir));
});

afterAll(async () => {
  if (contentId) await db.content.delete({ where: { id: contentId } }).catch(() => {});
  fs.rmSync(tmpDataDir, { recursive: true, force: true });
});

describe('documentMimeType', () => {
  it('.epub は application/epub+zip', () => {
    expect(documentMimeType('book.epub')).toBe('application/epub+zip');
  });

  it('.txt は octet-stream（クライアント側で文字コード判定するため charset を付けない）', () => {
    expect(documentMimeType('本文.txt')).toBe('application/octet-stream');
  });

  it('未知の拡張子は octet-stream', () => {
    expect(documentMimeType('unknown.xyz')).toBe('application/octet-stream');
  });
});

describe('GET /api/contents/:id/document/file', () => {
  it('Range 無しは 200 全体・octet-stream', async () => {
    const res = await request(app).get(`/api/contents/${contentId}/document/file`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/octet-stream');
    expect(res.headers['accept-ranges']).toBe('bytes');
    expect(Number(res.headers['content-length'])).toBe(Buffer.byteLength(BODY_TEXT, 'utf8'));
  });

  it('Range 指定で 206 と Content-Range を返す', async () => {
    const res = await request(app)
      .get(`/api/contents/${contentId}/document/file`)
      .set('Range', 'bytes=0-99');
    expect(res.status).toBe(206);
    expect(res.headers['content-range']).toMatch(/^bytes 0-99\/\d+$/);
    expect(res.headers['content-length']).toBe('100');
  });

  it('fileIndex 省略時は 0 として扱う（?fileIndex=0 と同一内容）', async () => {
    const res = await request(app).get(`/api/contents/${contentId}/document/file?fileIndex=0`);
    expect(res.status).toBe(200);
  });

  it('存在しない fileIndex は 404', async () => {
    const res = await request(app).get(`/api/contents/${contentId}/document/file?fileIndex=9`);
    expect(res.status).toBe(404);
  });

  it('存在しないコンテンツは 404', async () => {
    const res = await request(app).get('/api/contents/999999/document/file');
    expect(res.status).toBe(404);
  });

  it('DB にあるが実ファイルが無い場合は 404', async () => {
    const content = await db.content.create({
      data: { title: '__doc_missing__', contentTypeId: 'novel', path: 'nowhere' }
    });
    await db.contentFile.create({
      data: { contentId: content.id, fileIndex: 0, fileName: 'ghost.txt', length: null }
    });
    const res = await request(app).get(`/api/contents/${content.id}/document/file`);
    expect(res.status).toBe(404);
    await db.content.delete({ where: { id: content.id } }).catch(() => {});
  });

  it('ゴミ箱（deletedAt セット）のコンテンツは 404', async () => {
    await db.content.update({ where: { id: contentId }, data: { deletedAt: new Date() } });
    const res = await request(app).get(`/api/contents/${contentId}/document/file`);
    expect(res.status).toBe(404);
    await db.content.update({ where: { id: contentId }, data: { deletedAt: null } });
  });
});
