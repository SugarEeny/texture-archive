// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import { stubAuth } from '../test/stubAuth';
import { createDb } from '../helpers/prismaClient';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { createMediaRouter } from './media';
import { errorHandler } from '../middleware/errorHandler';

// publisher / creator / platform を `deleteMany`（前置詞つき）する上、共有 test.db では
// 他ファイルの publisher / creator / platform の deleteMany に巻き込まれて
// beforeAll で作った行が消える。専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../prisma/test77.db');
const db = createDb(`file:${testDbPath}`);

const TEST_PREFIX = '__media_icon_test__';

let tmpDataDir: string;
let app!: express.Express;
let publisherId: number;
let creatorId: number;
let platformId: number;
let noIconPublisherId: number;
let brokenPathCreatorId: number;

// data 相対パスへ実ファイルを置く
const writeIcon = async (relPath: string, body: string) => {
  const abs = path.join(tmpDataDir, relPath);
  await fs.promises.mkdir(path.dirname(abs), { recursive: true });
  await fs.promises.writeFile(abs, body);
};

beforeAll(async () => {
  tmpDataDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ta-media-icon-'));
  app = express();
  // タグ画像は視聴制限の scope を引くため認証コンテキストを載せる
  app.use(stubAuth());
  app.use('/api', createMediaRouter(db, tmpDataDir));
  app.use(errorHandler);

  const [publisher, creator, platform, noIcon, broken] = await Promise.all([
    db.publisher.create({ data: { name: `${TEST_PREFIX}pub` } }),
    db.creator.create({ data: { name: `${TEST_PREFIX}cre` } }),
    db.platform.create({ data: { name: `${TEST_PREFIX}plat`, type: 'purchase' } }),
    db.publisher.create({ data: { name: `${TEST_PREFIX}noicon` } }),
    db.creator.create({ data: { name: `${TEST_PREFIX}broken` } })
  ]);
  publisherId = publisher.id;
  creatorId = creator.id;
  platformId = platform.id;
  noIconPublisherId = noIcon.id;
  brokenPathCreatorId = broken.id;

  // 固定名（icon.<ext>）は内容ハッシュ入りの名前（icon-<hash>.<ext>）にする前の形式。
  // 既存データはそのまま DB の iconPath から配信できる（下の「ハッシュ入り」のテストと対）
  await Promise.all([
    db.publisher.update({
      where: { id: publisherId },
      data: { iconPath: `publishers/${publisherId}/icon.webp` }
    }),
    db.creator.update({
      where: { id: creatorId },
      data: { iconPath: `creators/${creatorId}/icon.png` }
    }),
    db.platform.update({
      where: { id: platformId },
      data: { iconPath: `platforms/${platformId}/icon.svg` }
    }),
    // ファイルは置かず、DB だけに残っているケース
    db.creator.update({
      where: { id: brokenPathCreatorId },
      data: { iconPath: `creators/${brokenPathCreatorId}/icon.png` }
    })
  ]);

  await Promise.all([
    writeIcon(`publishers/${publisherId}/icon.webp`, 'webp-bytes'),
    writeIcon(`creators/${creatorId}/icon.png`, 'png-bytes'),
    writeIcon(
      `platforms/${platformId}/icon.svg`,
      '<svg xmlns="http://www.w3.org/2000/svg"><path d="m0 0"/></svg>'
    )
  ]);
});

afterAll(async () => {
  await Promise.all([
    db.publisher.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } }),
    db.creator.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } }),
    db.platform.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } }),
    db.tag.deleteMany({ where: { title: { startsWith: TEST_PREFIX } } })
  ]);
  await db.$disconnect();
  await fs.promises.rm(tmpDataDir, { recursive: true, force: true });
});

describe('GET /api/media/:kind/:id/icon', () => {
  it('publishers のアイコンを iconPath の拡張子どおりの Content-Type で配信する', async () => {
    const res = await request(app).get(`/api/media/publishers/${publisherId}/icon`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/image\/webp/);
    expect(res.headers['cache-control']).toMatch(/no-cache/);
  });

  it('tags のアイコンを iconPath どおりに配信し、未設定・存在しないタグは 404', async () => {
    const tag = await db.tag.create({ data: { title: `${TEST_PREFIX}tag` } });
    const noIcon = await db.tag.create({ data: { title: `${TEST_PREFIX}tag-none` } });
    await db.tag.update({
      where: { id: tag.id },
      data: { iconPath: `tags/${tag.id}/icon-0123456789ab.png` }
    });
    await writeIcon(`tags/${tag.id}/icon-0123456789ab.png`, 'tag-bytes');

    const res = await request(app).get(`/api/media/tags/${tag.id}/icon`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/image\/png/);
    expect((res.body as Buffer).toString()).toBe('tag-bytes');
    expect((await request(app).get(`/api/media/tags/${noIcon.id}/icon`)).status).toBe(404);
    expect((await request(app).get('/api/media/tags/999999/icon')).status).toBe(404);
  });

  it('従来の固定名（icon.webp）のアイコンを、iconPath が指すままの中身で配信する', async () => {
    const res = await request(app).get(`/api/media/publishers/${publisherId}/icon`);
    expect(res.status).toBe(200);
    expect((res.body as Buffer).toString()).toBe('webp-bytes');
  });

  it('ハッシュ入りの名前（icon-<hash>.<ext>）を配信し、同じ場所に残った固定名より iconPath を優先する', async () => {
    const hashed = await db.publisher.create({
      data: { name: `${TEST_PREFIX}hashed` }
    });
    await db.publisher.update({
      where: { id: hashed.id },
      data: { iconPath: `publishers/${hashed.id}/icon-0123456789ab.png` }
    });
    await Promise.all([
      writeIcon(`publishers/${hashed.id}/icon.webp`, 'legacy-bytes'),
      writeIcon(`publishers/${hashed.id}/icon-0123456789ab.png`, 'hashed-bytes')
    ]);

    const res = await request(app).get(`/api/media/publishers/${hashed.id}/icon`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/image\/png/);
    expect((res.body as Buffer).toString()).toBe('hashed-bytes');
  });

  it('クエリ（?v=）付きでも配信する（ハッシュ入りの名前をキャッシュ回避に使うため）', async () => {
    const res = await request(app).get(
      `/api/media/publishers/${publisherId}/icon?v=icon-0123456789ab.png`
    );
    expect(res.status).toBe(200);
  });

  it('creators のアイコンを配信する（webp 固定ではなく png も読める）', async () => {
    const res = await request(app).get(`/api/media/creators/${creatorId}/icon`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/image\/png/);
  });

  it('creators のカバーを coverPath の拡張子どおりに配信し、未設定・存在しない ID は 404', async () => {
    const withCover = await db.creator.create({
      data: { name: `${TEST_PREFIX}cover`, coverPath: 'creator-covers/1/banner-0123456789ab.png' }
    });
    await writeIcon('creator-covers/1/banner-0123456789ab.png', 'cover-bytes');
    const res = await request(app).get(`/api/media/creators/${withCover.id}/cover`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/image\/png/);
    expect((await request(app).get(`/api/media/creators/${creatorId}/cover`)).status).toBe(404);
    expect((await request(app).get('/api/media/creators/999999999/cover')).status).toBe(404);
  });

  it('platforms のアイコンを配信する', async () => {
    const res = await request(app).get(`/api/media/platforms/${platformId}/icon`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/image\/svg\+xml/);
  });

  it('SVG には直リンクでスクリプトが動かないよう CSP を付ける', async () => {
    const res = await request(app).get(`/api/media/platforms/${platformId}/icon`);
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['content-security-policy']).toContain('sandbox');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('ラスタ画像には CSP を付けない', async () => {
    const res = await request(app).get(`/api/media/publishers/${publisherId}/icon`);
    expect(res.headers['content-security-policy']).toBeUndefined();
  });

  it('iconPath が null のときは 404', async () => {
    const res = await request(app).get(`/api/media/publishers/${noIconPublisherId}/icon`);
    expect(res.status).toBe(404);
  });

  it('iconPath はあるがファイルが無いときは 404', async () => {
    const res = await request(app).get(`/api/media/creators/${brokenPathCreatorId}/icon`);
    expect(res.status).toBe(404);
  });

  it('存在しない ID は 404', async () => {
    const res = await request(app).get('/api/media/platforms/999999/icon');
    expect(res.status).toBe(404);
  });

  it('数値でない ID は 404', async () => {
    const res = await request(app).get('/api/media/creators/abc/icon');
    expect(res.status).toBe(404);
  });

  it('iconPath が data ディレクトリの外を指していたら配信しない', async () => {
    const evil = await db.publisher.create({
      data: { name: `${TEST_PREFIX}evil`, iconPath: '../../../etc/passwd' }
    });
    const res = await request(app).get(`/api/media/publishers/${evil.id}/icon`);
    expect(res.status).toBe(400);
  });
});
