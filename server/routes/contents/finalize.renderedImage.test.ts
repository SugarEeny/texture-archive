// @vitest-environment node
/**
 * psd/clip の finalize 結合テスト。
 * - 手順6: image スロットに psd/clip を jpg と混在させて登録し、ImageMeta（描画寸法）・
 *   描画マスタ（.meta/rendered）・しおりの再マップ（files モード）を確認する
 * - 手順7: サムネ未設定の image 作品でスロットに psd/clip を含む場合、finalize が
 *   先頭ページから順に試してサーバでサムネを作ることを確認する
 * deleteMany するため専用 numbered DB（test180）を使う（.claude/rules/testing.md）。
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import path from 'path';
import os from 'os';
import sharp from 'sharp';
import { createTestDb } from '../../test/createTestApp';
import { createContentsFinalizeRouter } from './finalize';
import { stubAuth, ensureTestUser, TEST_USER_ID } from '../../test/stubAuth';
import { buildPsdBuffer, patchColorMode } from '../../test/fixtures/psdFixtures';
import type { FinalizeEvent } from '../../helpers/finalizeStream';

const db = createTestDb('test180.db');

let dataDir: string;
let app: express.Application;

const makeJpeg = (width: number, height: number, r: number): Promise<Buffer> =>
  sharp({ create: { width, height, channels: 3, background: { r, g: 0, b: 0 } } })
    .jpeg()
    .toBuffer();

/** NDJSON レスポンスから result イベントを取り出す */
function parseNdjsonResult(text: string): Extract<FinalizeEvent, { type: 'result' }> {
  const lines = text.split('\n').filter(Boolean);
  const last = JSON.parse(lines[lines.length - 1]) as FinalizeEvent;
  if (last.type !== 'result') {
    throw new Error(`last line is not result: ${lines[lines.length - 1]}`);
  }
  return last as Extract<FinalizeEvent, { type: 'result' }>;
}

async function writeStaging(
  contentId: number,
  slotIndex: number,
  files: { name: string; buf: Buffer }[]
): Promise<void> {
  const slotDir = path.join(dataDir, '.staging', String(contentId), `slot_${slotIndex}`);
  fs.mkdirSync(slotDir, { recursive: true });
  for (const f of files) fs.writeFileSync(path.join(slotDir, f.name), f.buf);
}

/** `.meta/rendered/` 配下に composite.* が 1 つ以上あるか */
function hasRenderedComposite(contentDir: string): boolean {
  const rootDir = path.join(contentDir, '.meta', 'rendered');
  if (!fs.existsSync(rootDir)) return false;
  for (const hashName of fs.readdirSync(rootDir)) {
    const hashDir = path.join(rootDir, hashName);
    for (const stampName of fs.readdirSync(hashDir)) {
      const stampDir = path.join(hashDir, stampName);
      if (fs.readdirSync(stampDir).some((f) => f.startsWith('composite.'))) return true;
    }
  }
  return false;
}

beforeEach(async () => {
  await ensureTestUser(db);
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-finalize-rendered-'));
  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createContentsFinalizeRouter(db, dataDir));

  await db.contentBookmark.deleteMany();
  await db.contentProgress.deleteMany();
  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.content.deleteMany();

  await db.contentType.upsert({
    where: { id: 'image' },
    create: { id: 'image', name: 'イラスト' },
    update: {}
  });
});

afterEach(async () => {
  await db.contentBookmark.deleteMany();
  await db.contentProgress.deleteMany();
  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.content.deleteMany();
  if (fs.existsSync(dataDir)) fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('finalize: psd/clip をページとして登録（手順6）', () => {
  it('image スロットに a.psd と b.jpg → ContentFile 2 行、ImageMeta 2 行、psd は描画寸法、描画マスタがある', async () => {
    const content = await db.content.create({
      data: { title: 'psd テスト', contentTypeId: 'image' }
    });
    await writeStaging(content.id, 0, [
      { name: 'a.psd', buf: buildPsdBuffer({ width: 8, height: 6 }) },
      { name: 'b.jpg', buf: await makeJpeg(4, 4, 100) }
    ]);

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ slots: [{ contentTypeId: 'image' }], contentTypeId: 'image' });

    expect(res.status).toBe(200);
    expect(parseNdjsonResult(res.text).success).toBe(true);

    const files = await db.contentFile.findMany({ where: { contentId: content.id } });
    expect(files).toHaveLength(2);

    const metas = await db.imageMeta.findMany({
      where: { contentId: content.id },
      orderBy: { fileIndex: 'asc' }
    });
    expect(metas).toHaveLength(2);
    const psdMeta = metas.find((m) => m.filePath === 'a.psd');
    expect(psdMeta?.width).toBe(8);
    expect(psdMeta?.height).toBe(6);

    const updated = await db.content.findUniqueOrThrow({ where: { id: content.id } });
    const contentDir = path.join(dataDir, updated.path!);
    expect(hasRenderedComposite(contentDir)).toBe(true);
  });

  it('壊れた psd でも登録は成功し、ImageMeta は正常分のみ 1 行', async () => {
    const content = await db.content.create({
      data: { title: '壊れpsdテスト', contentTypeId: 'image' }
    });
    await writeStaging(content.id, 0, [
      // colorMode=9（Lab）は ag-psd 非対応 → RenderedImageError('unsupported')
      { name: 'a.psd', buf: patchColorMode(buildPsdBuffer({ width: 4, height: 4 }), 9) },
      { name: 'b.jpg', buf: await makeJpeg(4, 4, 50) }
    ]);

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ slots: [{ contentTypeId: 'image' }], contentTypeId: 'image' });

    expect(res.status).toBe(200);
    expect(parseNdjsonResult(res.text).success).toBe(true);

    const metas = await db.imageMeta.findMany({ where: { contentId: content.id } });
    expect(metas).toHaveLength(1);
    expect(metas[0].filePath).toBe('b.jpg');
  });

  it('しおりの再マップが psd を含む並びで行われる（files モード）', async () => {
    const content = await db.content.create({
      data: { title: 'しおりテスト', contentTypeId: 'image' }
    });
    // 旧しおり: b.psd を指す（旧実装なら isImageFileName で弾かれ削除されていた）
    await db.contentBookmark.create({
      data: {
        userId: TEST_USER_ID,
        contentId: content.id,
        positionStart: 99,
        filePath: 'b.psd',
        fileName: null
      }
    });
    await writeStaging(content.id, 0, [
      { name: 'a.jpg', buf: await makeJpeg(4, 4, 10) },
      { name: 'b.psd', buf: buildPsdBuffer({ width: 4, height: 4 }) }
    ]);

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ slots: [{ contentTypeId: 'image' }], contentTypeId: 'image' });

    expect(res.status).toBe(200);

    const bookmarks = await db.contentBookmark.findMany({ where: { contentId: content.id } });
    // a.jpg が新ページ1、b.psd が新ページ2 → 削除されず positionStart=2 に更新される
    expect(bookmarks).toHaveLength(1);
    expect(bookmarks[0].filePath).toBe('b.psd');
    expect(bookmarks[0].positionStart).toBe(2);
  });
});

describe('finalize: psd/clip 作品の自動サムネ（手順7）', () => {
  it('psd だけでサムネ未設定 → .meta/thumbnail.webp ができる', async () => {
    const content = await db.content.create({
      data: { title: 'サムネテスト', contentTypeId: 'image', thumbnailPath: null }
    });
    await writeStaging(content.id, 0, [
      { name: 'a.psd', buf: buildPsdBuffer({ width: 10, height: 10 }) }
    ]);

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ slots: [{ contentTypeId: 'image' }], contentTypeId: 'image' });

    expect(res.status).toBe(200);

    const updated = await db.content.findUniqueOrThrow({ where: { id: content.id } });
    expect(updated.thumbnailPath).toBeTruthy();
    expect(fs.existsSync(path.join(dataDir, updated.thumbnailPath!))).toBe(true);
    expect(path.basename(updated.thumbnailPath!)).toBe('thumbnail.webp');
  });

  it('サムネ設定済みなら上書きしない', async () => {
    const content = await db.content.create({
      data: { title: 'サムネ既存テスト', contentTypeId: 'image' }
    });
    await writeStaging(content.id, 0, [
      { name: 'a.psd', buf: buildPsdBuffer({ width: 10, height: 10 }) }
    ]);
    const preThumbRel = 'dummy-existing/thumbnail.webp';
    await db.content.update({
      where: { id: content.id },
      data: { thumbnailPath: preThumbRel }
    });

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ slots: [{ contentTypeId: 'image' }], contentTypeId: 'image' });

    expect(res.status).toBe(200);

    const updated = await db.content.findUniqueOrThrow({ where: { id: content.id } });
    expect(updated.thumbnailPath).toBe(preThumbRel);
  });

  it('1 ページ目が壊れていれば 2 ページ目から作る', async () => {
    const content = await db.content.create({
      data: { title: '2ページ目サムネ', contentTypeId: 'image' }
    });
    await writeStaging(content.id, 0, [
      { name: 'a.psd', buf: patchColorMode(buildPsdBuffer({ width: 4, height: 4 }), 9) },
      { name: 'b.psd', buf: buildPsdBuffer({ width: 10, height: 10 }) }
    ]);

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ slots: [{ contentTypeId: 'image' }], contentTypeId: 'image' });

    expect(res.status).toBe(200);

    const updated = await db.content.findUniqueOrThrow({ where: { id: content.id } });
    expect(updated.thumbnailPath).toBeTruthy();
    expect(fs.existsSync(path.join(dataDir, updated.thumbnailPath!))).toBe(true);
  });

  it('バリアントでも作る', async () => {
    const content = await db.content.create({
      data: { title: 'バリアントサムネ', contentTypeId: 'image' }
    });
    await writeStaging(content.id, 0, [{ name: 'main.jpg', buf: await makeJpeg(4, 4, 1) }]);
    await writeStaging(content.id, 1, [
      { name: 'v.psd', buf: buildPsdBuffer({ width: 10, height: 10 }) }
    ]);

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({
        slots: [{ contentTypeId: 'image' }, { contentTypeId: 'image', label: 'バリアント' }],
        contentTypeId: 'image'
      });

    expect(res.status).toBe(200);

    const children = await db.content.findMany({ where: { parentContentId: content.id } });
    expect(children).toHaveLength(1);
    expect(children[0].thumbnailPath).toBeTruthy();
  });
});
