// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createDb } from '../../helpers/prismaClient';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { createContentsFinalizeRouter } from './finalize';
import { createContentsPageRouter } from './page';
import { archiveImagesToCbz } from '../../helpers/storage';
import { listCbzImageNames } from '../../helpers/cbzReader';
import { getPageCacheDir } from '../../helpers/pageCache';

const testDbPath = path.resolve(__dirname, '../../../prisma/test9.db');
const db = createDb(`file:${testDbPath}`);

let testDataDir: string;
let app: ReturnType<typeof express>;

beforeEach(async () => {
  testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-keeprebuild-'));
  app = express();
  app.use(express.json());
  app.use('/api', createContentsFinalizeRouter(db, testDataDir));
  app.use('/api', createContentsPageRouter(db, testDataDir));

  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: 'マンガ' },
    update: {}
  });
});

afterEach(async () => {
  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.content.deleteMany();
  await fs.promises.rm(testDataDir, { recursive: true, force: true });
});

/**
 * testDataDir に manga コンテンツ + 実 cbz + DB レコードを一式セットアップする。
 * 新構造: cbz は contentDir 直下に content.cbz として保存。
 * cbzFileName を指定すると content.cbz ではなく指定名で保存する（カスタム名テスト用）。
 */
async function setupMangaContent(
  imageNames: string[],
  cbzFileName: string = 'content.cbz'
): Promise<{ contentId: number; contentDir: string; cbzPath: string }> {
  const content = await db.content.create({
    data: { title: 'テスト作品', contentTypeId: 'manga' }
  });

  const contentDir = path.join(testDataDir, 'contents', 'other', String(content.id));
  fs.mkdirSync(contentDir, { recursive: true });

  const stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-stage-'));
  for (const name of imageNames) {
    fs.writeFileSync(path.join(stagingDir, name), `dummy:${name}`);
  }
  const tempFiles = imageNames.map((n) => ({ path: path.join(stagingDir, n), originalName: n }));
  await archiveImagesToCbz(contentDir, tempFiles);

  // archiveImagesToCbz は content.cbz を生成するため、カスタム名が必要な場合はリネームする
  const defaultCbzPath = path.join(contentDir, 'content.cbz');
  const cbzPath = path.join(contentDir, cbzFileName);
  if (cbzFileName !== 'content.cbz') {
    fs.renameSync(defaultCbzPath, cbzPath);
  }
  const relPath = `contents/other/${content.id}`;

  await db.content.update({ where: { id: content.id }, data: { path: relPath } });
  await db.contentFile.create({
    data: {
      contentId: content.id,
      fileIndex: 0,
      fileName: cbzFileName,
      length: imageNames.length,
      fileSize: BigInt(fs.statSync(cbzPath).size)
    }
  });
  for (let i = 0; i < imageNames.length; i++) {
    await db.imageMeta.create({
      data: {
        contentId: content.id,
        fileIndex: 0,
        entryIndex: i,
        pHash64: '0'.repeat(16),
        pHash256: '0'.repeat(64),
        filePath: cbzFileName,
        fileName: imageNames[i]
      }
    });
  }

  return { contentId: content.id, contentDir, cbzPath };
}

describe('POST /api/contents/:id/finalize — keep マニフェスト / エントリ名保持', () => {
  it('#1 cbz エントリ名を元名で保持し、数値順で並ぶ', async () => {
    const { contentId } = await setupMangaContent(['p001.jpg', 'p002.jpg', 'p003.jpg']);

    const res = await request(app)
      .post(`/api/contents/${contentId}/finalize`)
      .send({
        contentTypeId: 'manga',
        slots: [
          {
            keep: [
              { fileIndex: 0, entryName: 'p001.jpg' },
              { fileIndex: 0, entryName: 'p003.jpg' }
            ]
          }
        ]
      });

    expect(res.status).toBe(200);

    const updatedContent = await db.content.findUnique({ where: { id: contentId } });
    const rebuiltCbzPath = path.join(testDataDir, updatedContent!.path!, 'content.cbz');
    const entries = await listCbzImageNames(rebuiltCbzPath);
    // 元名保持 + 数値順: p001.jpg < p003.jpg
    expect(entries).toEqual(['p001.jpg', 'p003.jpg']);
  });

  it('#2b finalize 後にサーバのディスクキャッシュが削除される', async () => {
    const { contentId } = await setupMangaContent(['p001.jpg', 'p002.jpg', 'p003.jpg']);

    // 事前にキャッシュファイルを作成
    const cacheDir = getPageCacheDir(testDataDir, contentId);
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(path.join(cacheDir, '1-light.webp'), 'cached');
    expect(fs.existsSync(cacheDir)).toBe(true);

    await request(app)
      .post(`/api/contents/${contentId}/finalize`)
      .send({
        contentTypeId: 'manga',
        slots: [
          {
            keep: [
              { fileIndex: 0, entryName: 'p001.jpg' },
              { fileIndex: 0, entryName: 'p003.jpg' }
            ]
          }
        ]
      });

    // キャッシュディレクトリが消えている
    expect(fs.existsSync(cacheDir)).toBe(false);
  });

  it('#3 imageMeta が新ページ番号/entryIndex へ remap される', async () => {
    const { contentId } = await setupMangaContent(['p001.jpg', 'p002.jpg', 'p003.jpg']);

    await request(app)
      .post(`/api/contents/${contentId}/finalize`)
      .send({
        contentTypeId: 'manga',
        slots: [
          {
            keep: [
              { fileIndex: 0, entryName: 'p001.jpg' },
              { fileIndex: 0, entryName: 'p003.jpg' }
            ]
          }
        ]
      });

    const metas = await db.imageMeta.findMany({ where: { contentId } });
    // p002.jpg が削除されている
    expect(metas.find((m) => m.fileName === 'p002.jpg')).toBeUndefined();
    // p001.jpg は entryIndex=0 のまま
    const p001 = metas.find((m) => m.fileName === 'p001.jpg')!;
    expect(p001.entryIndex).toBe(0);
    // p003.jpg は entryIndex=2→1 に更新
    const p003 = metas.find((m) => m.fileName === 'p003.jpg')!;
    expect(p003.entryIndex).toBe(1);
  });
});

describe('POST /api/contents/:id/finalize — バグ修正回帰', () => {
  it('#4 2倍化した cbz + imageMeta を finalize が自己修復する（HTTP 200）', async () => {
    // 2倍化 cbz を意図的に作る: originalName が重複した tempFiles を archiveImagesToCbz に渡す
    const content = await db.content.create({
      data: { title: '2倍化テスト', contentTypeId: 'manga' }
    });
    const contentDir = path.join(testDataDir, 'contents', 'other', String(content.id));
    fs.mkdirSync(contentDir, { recursive: true });

    const stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-stage-doubled-'));
    const fileSeeds = ['a_p001.jpg', 'b_p001.jpg', 'a_p002.jpg', 'b_p002.jpg'];
    for (const f of fileSeeds) fs.writeFileSync(path.join(stagingDir, f), `dummy:${f}`);
    const doubledTempFiles = [
      { path: path.join(stagingDir, 'a_p001.jpg'), originalName: 'p001.jpg' },
      { path: path.join(stagingDir, 'b_p001.jpg'), originalName: 'p001.jpg' },
      { path: path.join(stagingDir, 'a_p002.jpg'), originalName: 'p002.jpg' },
      { path: path.join(stagingDir, 'b_p002.jpg'), originalName: 'p002.jpg' }
    ];
    await archiveImagesToCbz(contentDir, doubledTempFiles);

    const cbzPath = path.join(contentDir, 'content.cbz');
    const relPath = `contents/other/${content.id}`;
    await db.content.update({ where: { id: content.id }, data: { path: relPath } });
    await db.contentFile.create({
      data: {
        contentId: content.id,
        fileIndex: 0,
        fileName: 'content.cbz',
        length: 4, // 2倍化状態
        fileSize: BigInt(fs.statSync(cbzPath).size)
      }
    });
    for (const [ei, fn] of [
      [0, 'p001.jpg'],
      [1, 'p001.jpg'],
      [2, 'p002.jpg'],
      [3, 'p002.jpg']
    ] as [number, string][]) {
      await db.imageMeta.create({
        data: {
          contentId: content.id,
          fileIndex: 0,
          entryIndex: ei,
          pHash64: '0'.repeat(16),
          pHash256: '0'.repeat(64),
          filePath: 'content.cbz',
          fileName: fn
        }
      });
    }

    // keep に同名エントリを全 4 件含める（2倍化 cbz から buildKeepManifest が生成するケース）
    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({
        contentTypeId: 'manga',
        slots: [
          {
            keep: [
              { fileIndex: 0, entryName: 'p001.jpg' },
              { fileIndex: 0, entryName: 'p001.jpg' },
              { fileIndex: 0, entryName: 'p002.jpg' },
              { fileIndex: 0, entryName: 'p002.jpg' }
            ]
          }
        ]
      });

    expect(res.status).toBe(200); // P2002 で 500 にならない

    // cbz が 2 エントリに自己修復されている
    const updatedContent = await db.content.findUnique({ where: { id: content.id } });
    const rebuiltCbzPath = path.join(testDataDir, updatedContent!.path!, 'content.cbz');
    const entries = await listCbzImageNames(rebuiltCbzPath);
    expect(entries).toEqual(['p001.jpg', 'p002.jpg']);

    // ContentFile.length も 2 に修正
    const cf = await db.contentFile.findFirst({ where: { contentId: content.id } });
    expect(cf?.length).toBe(2);

    // imageMeta も 2 行に collapse
    const metas = await db.imageMeta.findMany({ where: { contentId: content.id } });
    expect(metas).toHaveLength(2);
  });

  it('#5 新規ページ挿入で imageMeta が上方シフト → P2002 なく 200', async () => {
    // 既存 cbz: p001, p003, p005; 新規 staging: p002, p004 → 数値順で途中に挿入
    // 旧コード: p003(old=1→new=2) が p005(old=2) と衝突して P2002
    const { contentId } = await setupMangaContent(['p001.jpg', 'p003.jpg', 'p005.jpg']);

    // staging に新規ページを置く
    const stagingSlot0 = path.join(testDataDir, '.staging', String(contentId), 'slot_0');
    fs.mkdirSync(stagingSlot0, { recursive: true });
    fs.writeFileSync(path.join(stagingSlot0, 'p002.jpg'), 'dummy:p002');
    fs.writeFileSync(path.join(stagingSlot0, 'p004.jpg'), 'dummy:p004');

    const res = await request(app)
      .post(`/api/contents/${contentId}/finalize`)
      .send({
        contentTypeId: 'manga',
        slots: [
          {
            keep: [
              { fileIndex: 0, entryName: 'p001.jpg' },
              { fileIndex: 0, entryName: 'p003.jpg' },
              { fileIndex: 0, entryName: 'p005.jpg' }
            ]
          }
        ]
      });

    expect(res.status).toBe(200); // 旧コードでは P2002 → 500

    // 再構築 cbz に 5 エントリが数値順で並んでいる
    const updatedContent = await db.content.findUnique({ where: { id: contentId } });
    const rebuiltCbzPath = path.join(testDataDir, updatedContent!.path!, 'content.cbz');
    const entries = await listCbzImageNames(rebuiltCbzPath);
    expect(entries).toEqual(['p001.jpg', 'p002.jpg', 'p003.jpg', 'p004.jpg', 'p005.jpg']);

    // 保持した imageMeta の entryIndex が新しい位置に更新されている
    const metas = await db.imageMeta.findMany({ where: { contentId } });
    const byName = Object.fromEntries(metas.map((m) => [m.fileName, m.entryIndex]));
    expect(byName['p001.jpg']).toBe(0);
    expect(byName['p003.jpg']).toBe(2);
    expect(byName['p005.jpg']).toBe(4);
  });
});

describe('POST /api/contents/:id/finalize — カスタム cbz ファイル名保持', () => {
  it('#6 元名 MyManga.cbz でリビルドし、孤児 content.cbz が生まれず ContentFile・imageMeta も整合する', async () => {
    const { contentId, contentDir } = await setupMangaContent(
      ['p001.jpg', 'p002.jpg', 'p003.jpg'],
      'MyManga.cbz'
    );

    const res = await request(app)
      .post(`/api/contents/${contentId}/finalize`)
      .send({
        contentTypeId: 'manga',
        slots: [
          {
            keep: [
              { fileIndex: 0, entryName: 'p001.jpg' },
              { fileIndex: 0, entryName: 'p003.jpg' }
            ]
          }
        ]
      });

    expect(res.status).toBe(200);

    // 再構築後も MyManga.cbz が contentDir 直下に存在し、2 エントリを持つ
    const rebuiltCbzPath = path.join(contentDir, 'MyManga.cbz');
    expect(fs.existsSync(rebuiltCbzPath)).toBe(true);
    const entries = await listCbzImageNames(rebuiltCbzPath);
    expect(entries).toEqual(['p001.jpg', 'p003.jpg']);

    // content.cbz 孤児が存在しない（cbz は 1 個だけ）
    const cbzFiles = fs.readdirSync(contentDir).filter((f) => f.endsWith('.cbz'));
    expect(cbzFiles).toHaveLength(1);
    expect(cbzFiles[0]).toBe('MyManga.cbz');

    // ContentFile が 1 レコード・fileName === 'MyManga.cbz'
    const contentFiles = await db.contentFile.findMany({ where: { contentId } });
    expect(contentFiles).toHaveLength(1);
    expect(contentFiles[0].fileName).toBe('MyManga.cbz');
    expect(contentFiles[0].length).toBe(2);

    // imageMeta.filePath が全て 'MyManga.cbz'（実ファイルと一致）
    const metas = await db.imageMeta.findMany({ where: { contentId } });
    expect(metas.every((m) => m.filePath === 'MyManga.cbz')).toBe(true);
  });
});

describe('GET /api/contents/:id/page/:n — キャッシュヘッダ', () => {
  it('#2a Cache-Control: private, no-cache を返す', async () => {
    const { contentId } = await setupMangaContent(['p001.jpg']);

    const pageRes = await request(app).get(`/api/contents/${contentId}/page/1`);
    expect(pageRes.status).toBe(200);
    expect(pageRes.headers['cache-control']).toBe('private, no-cache');
  });

  it('#2a ETag を送れば同一リソースは 304 になる', async () => {
    const { contentId } = await setupMangaContent(['p001.jpg']);

    const first = await request(app).get(`/api/contents/${contentId}/page/1`);
    expect(first.status).toBe(200);
    const etag = first.headers['etag'];
    expect(etag).toBeTruthy();

    const revalidate = await request(app)
      .get(`/api/contents/${contentId}/page/1`)
      .set('If-None-Match', etag);
    expect(revalidate.status).toBe(304);
  });
});

describe('POST /api/contents/:id/finalize — 画像・動画以外の keep 経路', () => {
  /** 1 ファイルだけ持つ作品を実ファイル + DB で用意する */
  async function setupSingleFile(typeId: string, fileName: string): Promise<number> {
    await db.contentType.upsert({
      where: { id: typeId },
      create: { id: typeId, name: typeId },
      update: {}
    });
    const content = await db.content.create({ data: { title: typeId, contentTypeId: typeId } });
    const dir = path.join(testDataDir, 'contents', 'other', String(content.id));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, fileName), 'old');
    await db.content.update({
      where: { id: content.id },
      data: { path: `contents/other/${content.id}` }
    });
    await db.contentFile.create({
      data: { contentId: content.id, fileIndex: 0, fileName, fileSize: BigInt(3) }
    });
    return content.id;
  }

  it.each([
    ['novel', 'old.txt', 'new.txt'],
    ['audio', 'old.mp3', 'new.mp3']
  ])(
    '%s: 残さず消して別の 1 ファイルを入れ直すと、新しいファイルだけが残る',
    async (typeId, oldName, newName) => {
      const contentId = await setupSingleFile(typeId, oldName);
      const slotDir = path.join(testDataDir, '.staging', String(contentId), 'slot_0');
      fs.mkdirSync(slotDir, { recursive: true });
      fs.writeFileSync(path.join(slotDir, newName), 'new');

      const res = await request(app)
        .post(`/api/contents/${contentId}/finalize`)
        .send({ contentTypeId: typeId, slots: [{ contentTypeId: typeId, keep: [] }] });
      expect(res.status).toBe(200);

      const content = await db.content.findUniqueOrThrow({ where: { id: contentId } });
      const dir = path.join(testDataDir, content.path!);
      expect(fs.existsSync(path.join(dir, newName))).toBe(true);
      expect(fs.existsSync(path.join(dir, oldName))).toBe(false);
      const files = await db.contentFile.findMany({ where: { contentId } });
      expect(files.map((f) => f.fileName)).toEqual([newName]);
    }
  );
});
