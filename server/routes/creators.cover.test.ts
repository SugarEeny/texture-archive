// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import sharp from 'sharp';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { createTestDb } from '../test/createTestApp';
import { writeImageImport } from '../test/writeImageImport';
import { createCreatorsRouter } from './creators';
import { createMediaRouter } from './media';
import { errorHandler } from '../middleware/errorHandler';

// クリエイターを `deleteMany` するため専用 numbered DB を使う
const db = createTestDb('test206.db');

const CREATOR_NAME = '__creator_cover_test__';

let dataDir: string;
let app: express.Express;
let creatorId: number;

// テスト用画像はコードで生成する（バイナリのフィクスチャをリポジトリに置かない）
const makePng = (width: number, height: number, red = 200) =>
  sharp({ create: { width, height, channels: 3, background: { r: red, g: 30, b: 30 } } })
    .png()
    .toBuffer();

const coverDir = (id = creatorId) => path.join(dataDir, 'creator-covers', String(id));
const exists = (p: string) =>
  fs.promises.access(p).then(
    () => true,
    () => false
  );
const postCover = (id: number | string, body: Buffer, type = 'image/png') =>
  request(app).post(`/api/creators/${id}/cover`).set('Content-Type', type).send(body);
const coverPathInDb = async (id = creatorId) =>
  (await db.creator.findUnique({ where: { id } }))?.coverPath;

/** 統合で引き継いだカバーを置く（消える側の id のディレクトリに残る画像を、残す側の coverPath が指す） */
async function inheritCover(fromId = creatorId + 9000): Promise<string> {
  const rel = `creator-covers/${fromId}/banner-inherited.png`;
  await fs.promises.mkdir(coverDir(fromId), { recursive: true });
  await fs.promises.writeFile(path.join(dataDir, rel), 'x');
  await db.creator.update({ where: { id: creatorId }, data: { coverPath: rel } });
  return rel;
}

beforeEach(async () => {
  dataDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ta-creator-cover-'));
  app = express();
  app.use(express.json());
  app.use('/api', createCreatorsRouter(db, dataDir));
  app.use('/api', createMediaRouter(db, dataDir));
  app.use(errorHandler);

  await db.creator.deleteMany({ where: { name: CREATOR_NAME } });
  creatorId = (await db.creator.create({ data: { name: CREATOR_NAME } })).id;
});

afterEach(async () => {
  vi.restoreAllMocks();
  await db.creator.deleteMany({ where: { name: CREATOR_NAME } });
  await fs.promises.rm(dataDir, { recursive: true, force: true });
});

describe('POST /api/creators/:id/cover', () => {
  it('png を登録すると coverPath が入り、ファイルが保存される', async () => {
    const png = await makePng(1200, 300);
    const res = await postCover(creatorId, png);

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(creatorId);
    expect(res.body.coverPath).toMatch(
      new RegExp(`^creator-covers/${creatorId}/banner-[0-9a-f]{12}\\.png$`)
    );
    expect(await coverPathInDb()).toBe(res.body.coverPath);
    const saved = await fs.promises.readFile(path.join(dataDir, res.body.coverPath));
    expect(saved.equals(png)).toBe(true);
  });

  it('既定では 1600px を超える画像も無加工で保存する', async () => {
    const png = await makePng(3200, 800);
    const res = await postCover(creatorId, png);
    const saved = await fs.promises.readFile(path.join(dataDir, res.body.coverPath));
    expect(saved.equals(png)).toBe(true);
  });

  it('縮小を有効にすると長辺 1600px に縮小して保存する', async () => {
    await writeImageImport(dataDir, { resize: { enabled: true, maxSize: 1600 } }, 'banner');
    const res = await postCover(creatorId, await makePng(3200, 800));
    const meta = await sharp(path.join(dataDir, res.body.coverPath)).metadata();
    expect(meta.width).toBe(1600);
    expect(meta.height).toBe(400);
  });

  it('別の画像で差し替えるとパスが変わり、古いファイルが消える', async () => {
    const first = await postCover(creatorId, await makePng(800, 200, 200));
    const second = await postCover(creatorId, await makePng(800, 200, 40));

    expect(second.status).toBe(200);
    expect(second.body.coverPath).not.toBe(first.body.coverPath);
    expect(await exists(path.join(dataDir, first.body.coverPath))).toBe(false);
    expect(await fs.promises.readdir(coverDir())).toEqual([path.basename(second.body.coverPath)]);
    expect(await coverPathInDb()).toBe(second.body.coverPath);
  });

  it('統合で引き継いだカバーを差し替えると、別の id のディレクトリにある古い画像も消える', async () => {
    const rel = await inheritCover();
    expect((await postCover(creatorId, await makePng(800, 200))).status).toBe(200);
    expect(await exists(path.dirname(path.join(dataDir, rel)))).toBe(false);
  });

  it('同じ画像を登録し直しても消えない（同名のファイルを keep で守る）', async () => {
    const png = await makePng(800, 200);
    const first = await postCover(creatorId, png);
    const again = await postCover(creatorId, png);

    expect(again.body.coverPath).toBe(first.body.coverPath);
    expect(await exists(path.join(dataDir, again.body.coverPath))).toBe(true);
  });

  it('SVG は 400 で、DB もファイルも変えない', async () => {
    const before = await postCover(creatorId, await makePng(400, 100));
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 2"/>');
    const res = await postCover(creatorId, svg, 'image/svg+xml');

    expect(res.status).toBe(400);
    expect(await coverPathInDb()).toBe(before.body.coverPath);
    expect(await exists(path.join(dataDir, before.body.coverPath))).toBe(true);
  });

  it('形式を判定できない本文は 400 で、DB は null のまま', async () => {
    const res = await postCover(creatorId, Buffer.from('fake image'), 'application/octet-stream');
    expect(res.status).toBe(400);
    expect(await coverPathInDb()).toBeNull();
  });

  it('空の本文は 400', async () => {
    const res = await postCover(creatorId, Buffer.alloc(0));
    expect(res.status).toBe(400);
    expect(await coverPathInDb()).toBeNull();
  });

  it('存在しないクリエイターは 404、ファイルも作らない', async () => {
    const res = await postCover(creatorId + 9999, await makePng(400, 100));
    expect(res.status).toBe(404);
    expect(await exists(path.join(dataDir, 'creator-covers'))).toBe(false);
  });

  it('id が整数でなければ 404', async () => {
    const res = await postCover('x', await makePng(400, 100));
    expect(res.status).toBe(404);
  });

  it('DB 更新に失敗したときは古いファイルを残す（新ファイル → DB 更新 → 古いファイル削除の順）', async () => {
    const first = await postCover(creatorId, await makePng(800, 200, 200));
    vi.spyOn(db.creator, 'update').mockRejectedValueOnce(new Error('db down'));
    const res = await postCover(creatorId, await makePng(800, 200, 40));

    expect(res.status).toBe(500);
    expect(await coverPathInDb()).toBe(first.body.coverPath);
    expect(await exists(path.join(dataDir, first.body.coverPath))).toBe(true);
  });
});

describe('DELETE /api/creators/:id/cover', () => {
  it('coverPath を null に戻し、ディレクトリごと消す', async () => {
    await postCover(creatorId, await makePng(800, 200));
    const res = await request(app).delete(`/api/creators/${creatorId}/cover`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: creatorId, coverPath: null });
    expect(await coverPathInDb()).toBeNull();
    expect(await exists(coverDir())).toBe(false);
  });

  it('統合で引き継いだカバーを外すと、別の id のディレクトリにある画像も消える', async () => {
    const rel = await inheritCover();
    expect((await request(app).delete(`/api/creators/${creatorId}/cover`)).status).toBe(200);
    expect(await exists(path.dirname(path.join(dataDir, rel)))).toBe(false);
  });

  it('未設定でも 200（冪等）', async () => {
    const res = await request(app).delete(`/api/creators/${creatorId}/cover`);
    expect(res.status).toBe(200);
    expect(res.body.coverPath).toBeNull();
  });

  it('存在しないクリエイター / 整数でない id は 404', async () => {
    const missing = await request(app).delete(`/api/creators/${creatorId + 9999}/cover`);
    expect(missing.status).toBe(404);
    const invalid = await request(app).delete('/api/creators/x/cover');
    expect(invalid.status).toBe(404);
  });
});

describe('クリエイターの削除と配信', () => {
  it('DELETE /api/creators/:id でカバーのディレクトリも消える', async () => {
    await postCover(creatorId, await makePng(800, 200));
    expect(await exists(coverDir())).toBe(true);

    const res = await request(app).delete(`/api/creators/${creatorId}`);
    expect(res.status).toBe(200);
    expect(await exists(coverDir())).toBe(false);
  });

  it('DELETE /api/creators/:id で、統合で引き継いだ別の id のディレクトリのカバーも消える', async () => {
    const rel = await inheritCover();
    expect((await request(app).delete(`/api/creators/${creatorId}`)).status).toBe(200);
    expect(await exists(path.dirname(path.join(dataDir, rel)))).toBe(false);
  });

  it('登録したカバーを GET /api/media/creators/:id/cover で配信する', async () => {
    const png = await makePng(800, 200);
    await postCover(creatorId, png);
    const res = await request(app).get(`/api/media/creators/${creatorId}/cover`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect((res.body as Buffer).equals(png)).toBe(true);
  });
});
