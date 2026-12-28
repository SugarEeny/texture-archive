// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createDb } from '../../helpers/prismaClient';
import path from 'path';
import fs from 'fs';
import os from 'os';
import sharp from 'sharp';
import { ZipArchive } from 'archiver';
import { createContentsFinalizeRouter } from './finalize';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';

const testDbPath = path.resolve(__dirname, '../../../prisma/test27.db');
const db = createDb(`file:${testDbPath}`);

let dataDir: string;
let app: express.Application;

const makeImage = (r: number, g: number, b: number): Promise<Buffer> =>
  sharp({ create: { width: 64, height: 64, channels: 3, background: { r, g, b } } })
    .png()
    .toBuffer();

/** 向きの違う濃淡の画像。単色は dHash が縮退して見分けられないので、上げ直しの検証にはこちらを使う */
const makeGradient = (dir: 'h' | 'v', seed: number): Promise<Buffer> => {
  const size = 64;
  const raw = Buffer.alloc(size * size * 3);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const t = dir === 'h' ? x : y;
      const v = (t * 4 + seed * 37) % 256;
      raw.set([v, (v + seed * 11) % 256, 255 - v], (y * size + x) * 3);
    }
  }
  return sharp(raw, { raw: { width: size, height: size, channels: 3 } })
    .png()
    .toBuffer();
};

async function writeStaging(
  contentId: number,
  slotIndex: number,
  files: { name: string; buf: Buffer }[]
) {
  const slotDir = path.join(dataDir, '.staging', String(contentId), `slot_${slotIndex}`);
  fs.mkdirSync(slotDir, { recursive: true });
  for (const f of files) {
    fs.writeFileSync(path.join(slotDir, f.name), f.buf);
  }
}

beforeEach(async () => {
  // ContentProgress / ContentBookmark の userId FK が参照する users 行を用意する
  await ensureTestUser(db);
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-test-'));
  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createContentsFinalizeRouter(db, dataDir));

  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.contentProgress.deleteMany();
  await db.contentBookmark.deleteMany();
  await db.content.deleteMany();

  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  await db.contentType.upsert({
    where: { id: 'image' },
    create: { id: 'image', name: 'イラスト' },
    update: {}
  });
  await db.contentType.upsert({
    where: { id: 'video' },
    create: { id: 'video', name: '動画' },
    update: {}
  });
});

afterEach(async () => {
  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.contentProgress.deleteMany();
  await db.contentBookmark.deleteMany();
  await db.content.deleteMany();

  if (fs.existsSync(dataDir)) {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

describe('finalize → ImageMeta 保存', () => {
  it('manga スロット 3 画像 → cbz 化されて ImageMeta 3 件（entryIndex=0,1,2）', async () => {
    const content = await db.content.create({
      data: { title: 'テスト漫画', contentTypeId: 'manga' }
    });
    const imgs = await Promise.all([
      makeImage(255, 0, 0),
      makeImage(0, 255, 0),
      makeImage(0, 0, 255)
    ]);
    await writeStaging(content.id, 0, [
      { name: 'p001.png', buf: imgs[0] },
      { name: 'p002.png', buf: imgs[1] },
      { name: 'p003.png', buf: imgs[2] }
    ]);

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ slots: [{ contentTypeId: 'manga' }], contentTypeId: 'manga' });

    expect(res.status).toBe(200);

    const hashes = await db.imageMeta.findMany({
      where: { contentId: content.id },
      orderBy: { entryIndex: 'asc' }
    });
    expect(hashes).toHaveLength(3);
    expect(hashes[0].fileIndex).toBe(0);
    expect(hashes[0].entryIndex).toBe(0);
    expect(hashes[1].entryIndex).toBe(1);
    expect(hashes[2].entryIndex).toBe(2);
    expect(hashes[0].pHash64).toMatch(/^[0-9a-f]{16}$/);
    expect(hashes[0].pHash256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('image 型スロット 2 画像 → cbz 化なし、ImageMeta 2 件（entryIndex=null）', async () => {
    const content = await db.content.create({
      data: { title: 'テストイラスト', contentTypeId: 'image' }
    });
    const imgs = await Promise.all([makeImage(128, 0, 128), makeImage(0, 128, 128)]);
    await writeStaging(content.id, 0, [
      { name: 'illust1.png', buf: imgs[0] },
      { name: 'illust2.png', buf: imgs[1] }
    ]);

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ slots: [{ contentTypeId: 'image' }], contentTypeId: 'image' });

    expect(res.status).toBe(200);

    const hashes = await db.imageMeta.findMany({
      where: { contentId: content.id },
      orderBy: { fileIndex: 'asc' }
    });
    expect(hashes).toHaveLength(2);
    expect(hashes[0].fileIndex).toBe(0);
    expect(hashes[0].entryIndex).toBeNull();
    expect(hashes[1].fileIndex).toBe(1);
    expect(hashes[1].entryIndex).toBeNull();
  });

  it('video 型スロット → ImageMeta 0 件', async () => {
    const content = await db.content.create({
      data: { title: 'テスト動画', contentTypeId: 'video' }
    });
    const stagingDir = path.join(dataDir, '.staging', String(content.id), 'slot_0');
    fs.mkdirSync(stagingDir, { recursive: true });
    fs.writeFileSync(path.join(stagingDir, 'video.mp4'), Buffer.from('fake-video-data'));

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ slots: [{ contentTypeId: 'video' }], contentTypeId: 'video' });

    expect(res.status).toBe(200);

    const count = await db.imageMeta.count({ where: { contentId: content.id } });
    expect(count).toBe(0);
  });

  it('variant スロット（slot_1 に manga 2 枚）→ child contentId に ImageMeta 2 件', async () => {
    const content = await db.content.create({
      data: { title: 'バリアントテスト', contentTypeId: 'manga' }
    });
    const mainImg = await makeImage(100, 100, 100);
    const variantImgs = await Promise.all([makeImage(200, 100, 50), makeImage(50, 200, 100)]);
    await writeStaging(content.id, 0, [{ name: 'main.png', buf: mainImg }]);
    await writeStaging(content.id, 1, [
      { name: 'v001.png', buf: variantImgs[0] },
      { name: 'v002.png', buf: variantImgs[1] }
    ]);

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({
        slots: [{ contentTypeId: 'manga' }, { contentTypeId: 'manga', label: 'バリアント' }],
        contentTypeId: 'manga'
      });

    expect(res.status).toBe(200);

    const mainHashes = await db.imageMeta.findMany({ where: { contentId: content.id } });
    expect(mainHashes).toHaveLength(1);

    const children = await db.content.findMany({ where: { parentContentId: content.id } });
    expect(children).toHaveLength(1);
    const childHashes = await db.imageMeta.findMany({ where: { contentId: children[0].id } });
    expect(childHashes).toHaveLength(2);
    expect(childHashes[0].entryIndex).not.toBeNull();

    // 差分グループは家族（本体 + バリアント）単位で finalize の最後に計算され、版は本体だけに立つ
    const root = await db.content.findUniqueOrThrow({ where: { id: content.id } });
    expect(root.diffGroupVersion).not.toBeNull();
    expect(children[0].diffGroupVersion).toBeNull();
  });

  it('壊れた画像混在 → finalize 200 + 正常分のみ ImageMeta 保存', async () => {
    const content = await db.content.create({
      data: { title: '壊れ画像テスト', contentTypeId: 'manga' }
    });
    const good = await makeImage(0, 128, 255);
    await writeStaging(content.id, 0, [
      { name: 'p001.png', buf: good },
      { name: 'p002.png', buf: Buffer.from('not-an-image') }
    ]);

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ slots: [{ contentTypeId: 'manga' }], contentTypeId: 'manga' });

    expect(res.status).toBe(200);

    const hashes = await db.imageMeta.findMany({ where: { contentId: content.id } });
    // 正常な p001.png (entryIndex=0) のみ保存される
    expect(hashes).toHaveLength(1);
    expect(hashes[0].entryIndex).toBe(0);
  });

  it('cbz アップロード（2 画像入り）→ ImageMeta 2 件（entryIndex=0,1）', async () => {
    const content = await db.content.create({
      data: { title: 'cbzテスト', contentTypeId: 'manga' }
    });
    const imgs = await Promise.all([makeImage(200, 100, 50), makeImage(50, 100, 200)]);

    // cbz を構築してステージングに置く
    const slotDir = path.join(dataDir, '.staging', String(content.id), 'slot_0');
    fs.mkdirSync(slotDir, { recursive: true });
    const cbzPath = path.join(slotDir, 'manga.cbz');
    await new Promise<void>((resolve, reject) => {
      const out = fs.createWriteStream(cbzPath);
      const archive = new ZipArchive({ zlib: { level: 0 } });
      out.on('close', () => resolve());
      archive.on('error', reject);
      archive.pipe(out);
      archive.append(imgs[0], { name: 'p001.png' });
      archive.append(imgs[1], { name: 'p002.png' });
      archive.finalize();
    });

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ slots: [{ contentTypeId: 'manga' }], contentTypeId: 'manga' });

    expect(res.status).toBe(200);

    const hashes = await db.imageMeta.findMany({
      where: { contentId: content.id },
      orderBy: { entryIndex: 'asc' }
    });
    expect(hashes).toHaveLength(2);
    expect(hashes[0].fileIndex).toBe(0);
    expect(hashes[0].entryIndex).toBe(0);
    expect(hashes[1].entryIndex).toBe(1);
    expect(hashes[0].pHash64).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe('通常経路の上げ直し → ImageMeta は新しいページだけになる', () => {
  const finalize = (contentId: number, type: string) =>
    request(app)
      .post(`/api/contents/${contentId}/finalize`)
      .send({ slots: [{ contentTypeId: type }], contentTypeId: type });

  it('manga を別の絵で上げ直すと、古いページのハッシュが残らない', async () => {
    const content = await db.content.create({
      data: { title: '上げ直し漫画', contentTypeId: 'manga' }
    });
    const before = await Promise.all([makeGradient('h', 1), makeGradient('h', 2)]);
    await writeStaging(content.id, 0, [
      { name: 'p001.png', buf: before[0] },
      { name: 'p002.png', buf: before[1] }
    ]);
    expect((await finalize(content.id, 'manga')).status).toBe(200);
    const oldHashes = (await db.imageMeta.findMany({ where: { contentId: content.id } })).map(
      (h) => h.pHash256
    );

    const after = await Promise.all([makeGradient('v', 3), makeGradient('v', 4)]);
    await writeStaging(content.id, 0, [
      { name: 'p001.png', buf: after[0] },
      { name: 'p002.png', buf: after[1] }
    ]);
    expect((await finalize(content.id, 'manga')).status).toBe(200);

    const rows = await db.imageMeta.findMany({ where: { contentId: content.id } });
    expect(rows).toHaveLength(2);
    // 前提: 新旧の絵はハッシュで見分けがつく
    expect(rows.some((r) => !oldHashes.includes(r.pHash256))).toBe(true);
    expect(rows.every((r) => !oldHashes.includes(r.pHash256))).toBe(true);
  });

  it('image 型で同じ名前の絵を上げ直しても、行が重複しない', async () => {
    const content = await db.content.create({
      data: { title: '上げ直し画像', contentTypeId: 'image' }
    });
    await writeStaging(content.id, 0, [{ name: 'a.png', buf: await makeGradient('h', 5) }]);
    expect((await finalize(content.id, 'image')).status).toBe(200);
    await writeStaging(content.id, 0, [{ name: 'a.png', buf: await makeGradient('v', 6) }]);
    expect((await finalize(content.id, 'image')).status).toBe(200);

    expect(await db.imageMeta.count({ where: { contentId: content.id } })).toBe(1);
  });
});
