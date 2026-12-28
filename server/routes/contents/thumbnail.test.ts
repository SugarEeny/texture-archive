// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { Mock } from 'vitest';

vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs')>();
  const mocked = {
    ...actual,
    existsSync: vi.fn().mockReturnValue(false),
    readdirSync: vi.fn().mockReturnValue([]),
    promises: {
      ...(actual as unknown as { promises: Record<string, unknown> }).promises,
      readdir: vi.fn().mockResolvedValue([]),
      writeFile: vi.fn().mockResolvedValue(undefined),
      unlink: vi.fn().mockResolvedValue(undefined)
    }
  };
  return { ...mocked, default: mocked };
});
vi.mock('../../helpers/thumbnail', async (importOriginal) => {
  // writeContentThumbnailFile は実装のまま使う（内部で呼ぶ buildContentPath 等は下の
  // storage モックが差し替え済み）。processThumbnail だけを恒等関数に差し替える
  const actual = await importOriginal<typeof import('../../helpers/thumbnail')>();
  return {
    ...actual,
    processThumbnail: vi.fn().mockImplementation((buf: Buffer) => Promise.resolve(buf))
  };
});
vi.mock('../../helpers/storage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../helpers/storage')>();
  return {
    ...actual,
    buildContentPath: vi.fn().mockResolvedValue('/tmp/content-path'),
    ensureDir: vi.fn(),
    toDataRelativePath: vi.fn().mockReturnValue('contents/1/thumbnail.webp')
  };
});

import request from 'supertest';
import express from 'express';
import * as fs from 'fs';
import path from 'path';
import { createDb } from '../../helpers/prismaClient';
import { errorHandler } from '../../middleware/errorHandler';
import { createContentsThumbnailRouter } from './thumbnail';

const testDbPath = path.resolve(__dirname, '../../../prisma/test32.db');
const db = createDb(`file:${testDbPath}`);

const app = express();
app.use('/api', createContentsThumbnailRouter(db, '/tmp/test-data'));
app.use(errorHandler);

let contentId: number;

beforeEach(async () => {
  await db.contentFile.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  const content = await db.content.create({
    data: { title: 'テスト漫画', contentTypeId: 'manga', path: 'contents/1' }
  });
  contentId = content.id;
  // clearAllMocks は実装を消さないため、既定値を毎回明示的に再設定する
  (fs.existsSync as Mock).mockReturnValue(false);
  (fs.readdirSync as Mock).mockReturnValue([]);
  (fs.promises.readdir as Mock).mockResolvedValue([]);
});

afterEach(async () => {
  await db.contentFile.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.content.deleteMany();
  vi.clearAllMocks();
});

describe('POST /api/contents/:id/thumbnail', () => {
  it('画像アップロードで thumbnail.webp を保存し thumbnailPath を更新する', async () => {
    const res = await request(app)
      .post(`/api/contents/${contentId}/thumbnail`)
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from('fake-image-data'));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      thumbnailUrl: `/api/media/${contentId}/thumbnail`
    });
    const writeFileMock = fs.promises.writeFile as Mock;
    expect(writeFileMock).toHaveBeenCalledTimes(1);
    expect(String(writeFileMock.mock.calls[0][0])).toContain('thumbnail.webp');
    const updated = await db.content.findUnique({ where: { id: contentId } });
    expect(updated?.thumbnailPath).toBe('contents/1/thumbnail.webp');
  });

  it('Content-Type ヘッダー無し（型の無い Blob を fetch で送った場合）でも保存できる', async () => {
    const res = await request(app)
      .post(`/api/contents/${contentId}/thumbnail`)
      .set('Content-Type', '')
      .send(Buffer.from('fake-image-data'));
    expect(res.status).toBe(200);
    const updated = await db.content.findUnique({ where: { id: contentId } });
    expect(updated?.thumbnailPath).toBe('contents/1/thumbnail.webp');
  });

  it('既存の thumbnail.* のみ削除してから保存する（他ファイルは残す）', async () => {
    (fs.existsSync as Mock).mockReturnValue(true);
    (fs.readdirSync as Mock).mockReturnValue(['thumbnail.png', 'other.txt']);
    (fs.promises.readdir as Mock).mockResolvedValue(['thumbnail.png', 'other.txt']);
    const res = await request(app)
      .post(`/api/contents/${contentId}/thumbnail`)
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from('fake-image-data'));
    expect(res.status).toBe(200);
    const unlinkMock = fs.promises.unlink as Mock;
    expect(unlinkMock).toHaveBeenCalledTimes(1);
    expect(String(unlinkMock.mock.calls[0][0])).toContain('thumbnail.png');
  });

  it('存在しないコンテンツは 404', async () => {
    const res = await request(app)
      .post('/api/contents/99999/thumbnail')
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from('fake-image-data'));
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/contents/:id/thumbnail', () => {
  it('thumbnail.* だけを消し thumbnailPath を null にする', async () => {
    await db.content.update({
      where: { id: contentId },
      data: { thumbnailPath: 'contents/1/.meta/thumbnail.webp' }
    });
    (fs.promises.readdir as Mock).mockResolvedValue(['thumbnail.webp', 'other.txt']);
    const res = await request(app).delete(`/api/contents/${contentId}/thumbnail`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
    const unlinkMock = fs.promises.unlink as Mock;
    expect(unlinkMock).toHaveBeenCalledTimes(1);
    expect(String(unlinkMock.mock.calls[0][0])).toContain('thumbnail.webp');
    const updated = await db.content.findUnique({ where: { id: contentId } });
    expect(updated?.thumbnailPath).toBeNull();
  });

  it('サムネイルが無くても 200（冪等）', async () => {
    const res = await request(app).delete(`/api/contents/${contentId}/thumbnail`);
    expect(res.status).toBe(200);
    expect(fs.promises.unlink as Mock).not.toHaveBeenCalled();
  });

  it('存在しないコンテンツは 404', async () => {
    const res = await request(app).delete('/api/contents/99999/thumbnail');
    expect(res.status).toBe(404);
  });
});
