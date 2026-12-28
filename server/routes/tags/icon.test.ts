// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import sharp from 'sharp';
import os from 'os';
import path from 'path';
import fs from 'fs';
import { createDb } from '../../helpers/prismaClient';
import { createTagsIconRouter } from './icon';
import { buildMetaDir } from '../../helpers/storage';
import { stubAuth } from '../../test/stubAuth';
import { errorHandler } from '../../middleware/errorHandler';

// tag / content を deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../../prisma/test191.db');
const db = createDb(`file:${testDbPath}`);

let dataDir: string;
let tagId: number;

const makePng = (r: number) =>
  sharp({ create: { width: 16, height: 16, channels: 3, background: { r, g: 20, b: 20 } } })
    .png()
    .toBuffer();

const buildApp = (user: Parameters<typeof stubAuth>[0] = {}) => {
  const app = express();
  app.use(express.json());
  app.use(stubAuth(user));
  app.use('/api', createTagsIconRouter(db, dataDir));
  app.use(errorHandler);
  return app;
};

const iconDir = (id: number) => path.join(dataDir, 'tags', String(id));
const listIcons = (id: number) =>
  fs.existsSync(iconDir(id)) ? fs.readdirSync(iconDir(id)).sort() : [];

/** 作品を作り、サムネイルを実ファイルとして置く（withThumb=false なら置かない） */
async function makeContent(
  opts: {
    tagged?: boolean;
    withThumb?: boolean;
    maturity?: string | null;
    deleted?: boolean;
    parent?: number;
  } = {}
) {
  const c = await db.content.create({
    data: {
      title: 'c',
      contentTypeId: 'manga',
      maturityRatingId: opts.maturity ?? null,
      deletedAt: opts.deleted ? new Date() : null,
      parentContentId: opts.parent ?? null
    }
  });
  if (opts.tagged !== false) {
    await db.contentTagAssignment.create({ data: { contentId: c.id, tagId } });
  }
  if (opts.withThumb !== false) {
    const meta = buildMetaDir(path.join(dataDir, 'contents', String(c.id)));
    fs.mkdirSync(meta, { recursive: true });
    fs.writeFileSync(path.join(meta, 'thumbnail.webp'), await makePng(200));
  }
  return c.id;
}

async function cleanup() {
  await db.contentTagAssignment.deleteMany();
  await db.content.updateMany({ data: { parentContentId: null } });
  await db.content.deleteMany();
  await db.tag.deleteMany();
  await db.tagCategory.deleteMany();
}

beforeAll(async () => {
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: 'manga' },
    update: {}
  });
  await db.maturityRating.upsert({
    where: { id: 'r18' },
    create: { id: 'r18', name: 'r18' },
    update: {}
  });
  await db.maturityRating.upsert({
    where: { id: 'all' },
    create: { id: 'all', name: 'all' },
    update: {}
  });
});

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-tag-icon-'));
  await cleanup();
  const cat = await db.tagCategory.create({ data: { name: 'cat' } });
  tagId = (await db.tag.create({ data: { title: 'tag', categoryId: cat.id } })).id;
});

afterEach(async () => {
  await cleanup();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

afterAll(async () => {
  await db.$disconnect();
});

const upload = (buf: Buffer, id = tagId) =>
  request(buildApp())
    .post(`/api/tags/${id}/icon`)
    .set('Content-Type', 'application/octet-stream')
    .send(buf);

describe('POST /api/tags/:id/icon', () => {
  it('ハッシュ入りの名前で保存し iconPath を更新する', async () => {
    const res = await upload(await makePng(10));
    expect(res.status).toBe(200);
    const tag = await db.tag.findUniqueOrThrow({ where: { id: tagId } });
    expect(tag.iconPath).toMatch(new RegExp(`^tags/${tagId}/icon-[0-9a-f]{12}\\.png$`));
    expect(fs.existsSync(path.join(dataDir, tag.iconPath!))).toBe(true);
  });

  it('Content-Type ヘッダー無しでも保存できる', async () => {
    const res = await request(buildApp())
      .post(`/api/tags/${tagId}/icon`)
      .set('Content-Type', '')
      .send(await makePng(10));
    expect(res.status).toBe(200);
  });

  it('差し替えると古いファイルが消える', async () => {
    await upload(await makePng(10));
    await upload(await makePng(90));
    const tag = await db.tag.findUniqueOrThrow({ where: { id: tagId } });
    expect(listIcons(tagId)).toEqual([path.basename(tag.iconPath!)]);
  });

  it('存在しないタグは 404', async () => {
    expect((await upload(await makePng(10), 999999)).status).toBe(404);
  });

  it('画像でないバイト列は 400 で iconPath は変わらない', async () => {
    const res = await upload(Buffer.from('not an image'));
    expect(res.status).toBe(400);
    expect((await db.tag.findUniqueOrThrow({ where: { id: tagId } })).iconPath).toBeNull();
  });
});

describe('POST /api/tags/:id/icon/from-content', () => {
  const copy = (contentId: unknown, id = tagId, app = buildApp()) =>
    request(app).post(`/api/tags/${id}/icon/from-content`).send({ contentId });

  it('作品のサムネイルをコピーして設定する（元を消しても残る）', async () => {
    const contentId = await makeContent();
    const res = await copy(contentId);
    expect(res.status).toBe(200);
    const tag = await db.tag.findUniqueOrThrow({ where: { id: tagId } });
    expect(tag.iconPath).toMatch(new RegExp(`^tags/${tagId}/icon-[0-9a-f]{12}\\.`));
    fs.rmSync(path.join(dataDir, 'contents'), { recursive: true });
    expect(fs.existsSync(path.join(dataDir, tag.iconPath!))).toBe(true);
  });

  it('このタグが付いていない作品は 400', async () => {
    const contentId = await makeContent({ tagged: false });
    expect((await copy(contentId)).status).toBe(400);
    expect((await db.tag.findUniqueOrThrow({ where: { id: tagId } })).iconPath).toBeNull();
  });

  it('サムネイルが無い作品は 404', async () => {
    const contentId = await makeContent({ withThumb: false });
    expect((await copy(contentId)).status).toBe(404);
  });

  it('存在しない作品・存在しないタグは 404', async () => {
    expect((await copy(999999)).status).toBe(404);
    const contentId = await makeContent();
    expect((await copy(contentId, 999999)).status).toBe(404);
  });

  it('削除済み・バリアント子の作品は 404', async () => {
    const parent = await makeContent();
    const deleted = await makeContent({ deleted: true });
    const child = await makeContent({ parent });
    expect((await copy(deleted)).status).toBe(404);
    expect((await copy(child)).status).toBe(404);
  });

  it('視聴制限で見えない作品は 404', async () => {
    const contentId = await makeContent({ maturity: 'r18' });
    const restricted = buildApp({ role: 'user', allowedMaturityIds: ['all'], allowUnrated: false });
    expect((await copy(contentId, tagId, restricted)).status).toBe(404);
  });

  it('contentId が整数でなければ 400', async () => {
    expect((await copy('abc')).status).toBe(400);
    expect((await copy(undefined)).status).toBe(400);
  });
});

describe('DELETE /api/tags/:id/icon', () => {
  it('iconPath を null にしてディレクトリのファイルを全て消す', async () => {
    await upload(await makePng(10));
    const res = await request(buildApp()).delete(`/api/tags/${tagId}/icon`);
    expect(res.status).toBe(200);
    expect((await db.tag.findUniqueOrThrow({ where: { id: tagId } })).iconPath).toBeNull();
    expect(listIcons(tagId)).toEqual([]);
  });

  it('未設定でも 200（冪等）。存在しないタグは 404', async () => {
    expect((await request(buildApp()).delete(`/api/tags/${tagId}/icon`)).status).toBe(200);
    expect((await request(buildApp()).delete('/api/tags/999999/icon')).status).toBe(404);
  });
});
