// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import { execFileSync } from 'child_process';
import ffmpegPath from 'ffmpeg-static';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { createDb } from '../helpers/prismaClient';
import { createAudioRouter } from './audio';

const testDbPath = path.resolve(__dirname, '../../prisma/test.db');
const db = createDb(`file:${testDbPath}`);

let tmpDataDir: string;
let app!: express.Express;
let contentId: number;

beforeAll(async () => {
  tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aud_test_'));
  const albumDir = path.join(tmpDataDir, 'album');
  fs.mkdirSync(albumDir, { recursive: true });
  const mp3 = path.join(albumDir, '01 track.mp3');
  // 1秒の mp3 をフィクスチャとして生成
  execFileSync(
    ffmpegPath as string,
    ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-c:a', 'libmp3lame', '-y', mp3],
    { stdio: 'ignore' }
  );

  await db.contentType.upsert({
    where: { id: 'audio' },
    create: { id: 'audio', name: 'オーディオ' },
    update: {}
  });
  const content = await db.content.create({
    data: { title: '__aud_test__', contentTypeId: 'audio', path: 'album' }
  });
  contentId = content.id;
  await db.contentFile.create({
    data: { contentId, fileIndex: 0, fileName: '01 track.mp3', length: 1000 }
  });

  app = express();
  app.use(express.json());
  app.use('/api', createAudioRouter(db, tmpDataDir));
});

afterAll(async () => {
  if (contentId) await db.content.delete({ where: { id: contentId } }).catch(() => {});
  fs.rmSync(tmpDataDir, { recursive: true, force: true });
});

describe('GET /api/contents/:id/audio/file', () => {
  it('Range 無しは 200 全体・audio/mpeg', async () => {
    const res = await request(app).get(`/api/contents/${contentId}/audio/file`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('audio/mpeg');
    expect(res.headers['accept-ranges']).toBe('bytes');
  });

  it('Range 指定で 206 と Content-Range を返す', async () => {
    const res = await request(app)
      .get(`/api/contents/${contentId}/audio/file`)
      .set('Range', 'bytes=0-99');
    expect(res.status).toBe(206);
    expect(res.headers['content-range']).toMatch(/^bytes 0-99\/\d+$/);
    expect(res.headers['content-length']).toBe('100');
  });

  it('キャッシュバスト ?v= 付きでも配信できる', async () => {
    const res = await request(app).get(`/api/contents/${contentId}/audio/file?fileIndex=0&v=123`);
    expect(res.status).toBe(200);
  });

  it('存在しない fileIndex は 404', async () => {
    const res = await request(app).get(`/api/contents/${contentId}/audio/file?fileIndex=9`);
    expect(res.status).toBe(404);
  });

  it('存在しないコンテンツは 404', async () => {
    const res = await request(app).get('/api/contents/999999/audio/file');
    expect(res.status).toBe(404);
  });

  it('DB にあるが実ファイルが無い場合は 404', async () => {
    const content = await db.content.create({
      data: { title: '__aud_missing__', contentTypeId: 'audio', path: 'nowhere' }
    });
    await db.contentFile.create({
      data: { contentId: content.id, fileIndex: 0, fileName: 'ghost.mp3', length: 1000 }
    });
    const res = await request(app).get(`/api/contents/${content.id}/audio/file`);
    expect(res.status).toBe(404);
    await db.content.delete({ where: { id: content.id } }).catch(() => {});
  });

  it('ゴミ箱（deletedAt セット）のコンテンツは 404', async () => {
    await db.content.update({ where: { id: contentId }, data: { deletedAt: new Date() } });
    const res = await request(app).get(`/api/contents/${contentId}/audio/file`);
    expect(res.status).toBe(404);
    // 復元すれば再び配信できる
    await db.content.update({ where: { id: contentId }, data: { deletedAt: null } });
    const restored = await request(app).get(`/api/contents/${contentId}/audio/file`);
    expect(restored.status).toBe(200);
  });
});
