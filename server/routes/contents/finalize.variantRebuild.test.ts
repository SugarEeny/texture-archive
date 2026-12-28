// @vitest-environment node
/**
 * finalize — 既存バリアント in-place リビルド統合テスト
 *
 * existingContentId 付きスロットで既存バリアントが新規作成されず in-place 更新され、
 * ページ削除・ファイル追加（APPEND）・imageMeta remap が正しく動作することを検証。
 *
 * 新構造: バリアントは自身の ID をリーフとする自己完結ディレクトリ
 *   data/contents/other/{variantId}/content.cbz（またはルーズファイル）
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createDb } from '../../helpers/prismaClient';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { createContentsFinalizeRouter } from './finalize';
import type { FinalizeEvent } from '../../helpers/finalizeStream';

function parseNdjsonResult(
  text: string
): Extract<FinalizeEvent, { type: 'result'; success: true }> {
  const lines = text.split('\n').filter(Boolean);
  return JSON.parse(lines[lines.length - 1]) as Extract<
    FinalizeEvent,
    { type: 'result'; success: true }
  >;
}
import { createContentsBookmarksRouter } from './bookmarks';
import { archiveImagesToCbz } from '../../helpers/storage';
import { listCbzImageNames } from '../../helpers/cbzReader';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';

const testDbPath = path.resolve(__dirname, '../../../prisma/test12.db');
const db = createDb(`file:${testDbPath}`);

let testDataDir: string;
let app: ReturnType<typeof express>;

beforeEach(async () => {
  // ContentProgress / ContentBookmark の userId FK が参照する users 行を用意する
  await ensureTestUser(db);
  testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-fin-variant-'));
  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createContentsFinalizeRouter(db, testDataDir));
  app.use('/api', createContentsBookmarksRouter(db, testDataDir));

  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.contentProgress.deleteMany();
  await db.contentBookmark.deleteMany();
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: 'マンガ' },
    update: {}
  });
  await db.contentType.upsert({
    where: { id: 'image' },
    create: { id: 'image', name: 'イラスト' },
    update: {}
  });
});

afterEach(async () => {
  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.contentProgress.deleteMany();
  await db.contentBookmark.deleteMany();
  await db.content.deleteMany();
  await fs.promises.rm(testDataDir, { recursive: true, force: true });
});

/**
 * 親コンテンツ + 既存バリアントをセットアップする（新構造）。
 * バリアントは自身の ID をリーフとする自己完結ディレクトリを持つ。
 * 親に owner 関連なし → both 親 / バリアント は other/{id} フォルダ
 */
async function setupParentWithVariant(imageNames: string[]): Promise<{
  parentId: number;
  variantId: number;
  variantBasePath: string;
  variantRelPath: string;
}> {
  const parent = await db.content.create({
    data: { title: '親作品', contentTypeId: 'manga' }
  });

  const variant = await db.content.create({
    data: {
      title: '親作品',
      contentTypeId: 'manga',
      parentContentId: parent.id,
      label: 'バリアント1'
    }
  });

  // 新構造: バリアント自身の ID をリーフとする dir
  const variantBasePath = path.join(testDataDir, 'contents', 'other', String(variant.id));
  fs.mkdirSync(variantBasePath, { recursive: true });

  const stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-stage-v-'));
  for (const name of imageNames) {
    fs.writeFileSync(path.join(stagingDir, name), `dummy:${name}`);
  }
  const tempFiles = imageNames.map((n) => ({ path: path.join(stagingDir, n), originalName: n }));
  await archiveImagesToCbz(variantBasePath, tempFiles);

  const cbzPath = path.join(variantBasePath, 'content.cbz');
  const variantRelPath = `contents/other/${variant.id}`;

  await db.content.update({ where: { id: variant.id }, data: { path: variantRelPath } });
  await db.contentFile.create({
    data: {
      contentId: variant.id,
      fileIndex: 0,
      fileName: 'content.cbz',
      length: imageNames.length,
      fileSize: BigInt(fs.statSync(cbzPath).size)
    }
  });
  for (let i = 0; i < imageNames.length; i++) {
    await db.imageMeta.create({
      data: {
        contentId: variant.id,
        fileIndex: 0,
        entryIndex: i,
        pHash64: '0'.repeat(16),
        pHash256: '0'.repeat(64),
        filePath: 'content.cbz',
        fileName: imageNames[i]
      }
    });
  }

  return { parentId: parent.id, variantId: variant.id, variantBasePath, variantRelPath };
}

describe('POST /api/contents/:id/finalize — 既存バリアント in-place リビルド', () => {
  it('#1 existingContentId 付きスロット: バリアントが新規作成されず in-place 更新される', async () => {
    const { parentId, variantId } = await setupParentWithVariant([
      'p001.jpg',
      'p002.jpg',
      'p003.jpg'
    ]);

    const countBefore = await db.content.count({ where: { parentContentId: parentId } });
    expect(countBefore).toBe(1);

    const res = await request(app)
      .post(`/api/contents/${parentId}/finalize`)
      .send({
        contentTypeId: 'manga',
        slots: [
          { label: 'main' }, // slot_0: メインスロット（staging なし = スキップ）
          {
            existingContentId: variantId,
            keep: [
              { fileIndex: 0, entryName: 'p001.jpg' },
              { fileIndex: 0, entryName: 'p003.jpg' }
            ]
          }
        ]
      });

    expect(res.status).toBe(200);

    // 新規バリアントが作成されていないこと
    const countAfter = await db.content.count({ where: { parentContentId: parentId } });
    expect(countAfter).toBe(1); // 増えていない

    // cbz が再構築されている（バリアント自身の dir の content.cbz）
    const updatedVariant = await db.content.findUnique({ where: { id: variantId } });
    const cbzPath = path.join(testDataDir, updatedVariant!.path!, 'content.cbz');
    const entries = await listCbzImageNames(cbzPath);
    expect(entries).toEqual(['p001.jpg', 'p003.jpg']);

    // imageMeta から p002.jpg が消えている
    const metas = await db.imageMeta.findMany({ where: { contentId: variantId } });
    expect(metas.find((m) => m.fileName === 'p002.jpg')).toBeUndefined();
    expect(metas).toHaveLength(2);
  });

  it('#2 existingContentId + 新規ファイル追加（APPEND）: staging が末尾に追加される', async () => {
    const { parentId, variantId } = await setupParentWithVariant(['p001.jpg', 'p002.jpg']);

    // staging に新規ページ
    const stagingDir = path.join(testDataDir, '.staging', String(parentId), 'slot_1');
    fs.mkdirSync(stagingDir, { recursive: true });
    fs.writeFileSync(path.join(stagingDir, 'p003.jpg'), 'dummy:p003');

    const res = await request(app)
      .post(`/api/contents/${parentId}/finalize`)
      .send({
        contentTypeId: 'manga',
        slots: [
          { label: 'main' },
          {
            existingContentId: variantId,
            keep: [
              { fileIndex: 0, entryName: 'p001.jpg' },
              { fileIndex: 0, entryName: 'p002.jpg' }
            ]
          }
        ]
      });

    expect(res.status).toBe(200);

    const updatedVariant = await db.content.findUnique({ where: { id: variantId } });
    const cbzPath = path.join(testDataDir, updatedVariant!.path!, 'content.cbz');
    const entries = await listCbzImageNames(cbzPath);
    expect(entries).toEqual(['p001.jpg', 'p002.jpg', 'p003.jpg']);
  });

  it('#3 variantIds レスポンスに existingContentId 付きスロットは含まれない（新規作成ではないため）', async () => {
    const { parentId, variantId } = await setupParentWithVariant(['p001.jpg']);

    const res = await request(app)
      .post(`/api/contents/${parentId}/finalize`)
      .send({
        contentTypeId: 'manga',
        slots: [
          { label: 'main' },
          {
            existingContentId: variantId,
            keep: [{ fileIndex: 0, entryName: 'p001.jpg' }]
          }
        ]
      });

    expect(res.status).toBe(200);
    // variantIds には existingContentId 付きスロット由来の id が含まれない
    expect(parseNdjsonResult(res.text).variantIds).not.toContainEqual(
      expect.objectContaining({ id: variantId })
    );
  });
});

/**
 * image 型（files モード）バリアントをセットアップする（新構造）。
 * バリアントは自身の ID をリーフとする自己完結ディレクトリに独立画像ファイルが並ぶ。
 */
async function setupParentWithImageVariant(imageNames: string[]): Promise<{
  parentId: number;
  variantId: number;
  variantBasePath: string;
  variantRelPath: string;
}> {
  const parent = await db.content.create({
    data: { title: '親作品', contentTypeId: 'image' }
  });
  const variant = await db.content.create({
    data: {
      title: '親作品',
      contentTypeId: 'image',
      parentContentId: parent.id,
      label: 'バリアント1'
    }
  });

  const variantBasePath = path.join(testDataDir, 'contents', 'other', String(variant.id));
  fs.mkdirSync(variantBasePath, { recursive: true });

  for (let i = 0; i < imageNames.length; i++) {
    const name = imageNames[i];
    fs.writeFileSync(path.join(variantBasePath, name), `dummy:${name}`);
    await db.contentFile.create({
      data: {
        contentId: variant.id,
        fileIndex: i,
        fileName: name,
        length: 1,
        fileSize: BigInt(6 + name.length)
      }
    });
    await db.imageMeta.create({
      data: {
        contentId: variant.id,
        fileIndex: i,
        entryIndex: null,
        pHash64: '0'.repeat(16),
        pHash256: '0'.repeat(64),
        filePath: name,
        fileName: null
      }
    });
  }

  const variantRelPath = `contents/other/${variant.id}`;
  await db.content.update({ where: { id: variant.id }, data: { path: variantRelPath } });

  return { parentId: parent.id, variantId: variant.id, variantBasePath, variantRelPath };
}

describe('POST /api/contents/:id/finalize — files モード バリアント BM ページ番号再現テスト', () => {
  /**
   * #5 files モード: 3ページ目BM → p1,p2を削除して同名で再追加 → BM が page 3 のまま
   */
  it('#5 files モード: 3ページ目BM → p1,p2削除+再追加後も positionStart=3', async () => {
    const { parentId, variantId } = await setupParentWithImageVariant([
      'p1.jpg',
      'p2.jpg',
      'p3.jpg'
    ]);

    // 3ページ目にブックマーク作成（実アンカー解決: filePath='p3.jpg', fileName=null）
    const bmRes = await request(app).post(`/api/contents/${variantId}/bookmarks`).send({ page: 3 });
    expect(bmRes.status).toBe(201);
    const bmId: number = bmRes.body.id;
    expect(bmRes.body.positionStart).toBe(3);
    expect(bmRes.body.filePath).toBe('p3.jpg');
    expect(bmRes.body.fileName).toBeNull();

    // staging に p1.jpg, p2.jpg を再追加（p3 は keep で保持）
    const stagingDir = path.join(testDataDir, '.staging', String(parentId), 'slot_1');
    fs.mkdirSync(stagingDir, { recursive: true });
    fs.writeFileSync(path.join(stagingDir, 'p1.jpg'), 'dummy:p1-new');
    fs.writeFileSync(path.join(stagingDir, 'p2.jpg'), 'dummy:p2-new');

    // finalize: keep=[fileIndex:2(p3.jpg)] のみ、p1/p2 は削除して再追加
    const finalizeRes = await request(app)
      .post(`/api/contents/${parentId}/finalize`)
      .send({
        contentTypeId: 'image',
        slots: [
          { label: 'main' },
          {
            existingContentId: variantId,
            keep: [{ fileIndex: 2, entryName: null }]
          }
        ]
      });
    expect(finalizeRes.status).toBe(200);

    // content_files: p1,p2,p3 の 3 件が fileIndex 0,1,2 で並ぶ
    const files = await db.contentFile.findMany({
      where: { contentId: variantId },
      orderBy: { fileIndex: 'asc' }
    });
    expect(files.map((f) => f.fileName)).toEqual(['p1.jpg', 'p2.jpg', 'p3.jpg']);

    // BM の positionStart が 3 のまま（files モード remap 修正前は 1 になる）
    const bm = await db.contentBookmark.findUnique({ where: { id: bmId } });
    expect(bm).not.toBeNull();
    expect(bm!.positionStart).toBe(3);
    expect(bm!.filePath).toBe('p3.jpg');
  });
});
