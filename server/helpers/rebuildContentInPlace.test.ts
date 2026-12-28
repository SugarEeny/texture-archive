// @vitest-environment node
/**
 * rebuildContentInPlace — keep マニフェストに基づいて既存 Content を in-place 再構築するヘルパー。
 * applyKeepRebuild → content.path 更新 → createContentFiles → applyMetaRemap の一連を実行する。
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createDb } from './prismaClient';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { archiveImagesToCbz } from './storage';
import { listCbzImageNames } from './cbzReader';
import { rebuildContentInPlace } from './rebuildContentInPlace';
import { ensureTestUser, TEST_USER_ID } from '../test/stubAuth';
import { buildPsdBuffer } from '../test/fixtures/psdFixtures';
import { getRenderedImageMaster } from './renderedImage/renderedImageStore';

const testDbPath = path.resolve(__dirname, '../../prisma/test11.db');
const db = createDb(`file:${testDbPath}`);

let testDataDir: string;

beforeEach(async () => {
  // ContentProgress / ContentBookmark の userId FK が参照する users 行を用意する
  await ensureTestUser(db);
  testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-rebuildip-'));
  await db.contentAnnotation.deleteMany();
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
    where: { id: 'video' },
    create: { id: 'video', name: '動画' },
    update: {}
  });
});

afterEach(async () => {
  await db.contentAnnotation.deleteMany();
  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.contentProgress.deleteMany();
  await db.contentBookmark.deleteMany();
  await db.content.deleteMany();
  await fs.promises.rm(testDataDir, { recursive: true, force: true });
});

/**
 * テスト用 manga コンテンツ + cbz + DB レコードを作成する。
 * 新構造: ファイルは basePath 直下、cbz 名は content.cbz、relPath はスロットなし
 */
async function setupContent(
  imageNames: string[],
  parentContentId?: number
): Promise<{
  contentId: number;
  basePath: string;
  cbzPath: string;
  relPath: string;
}> {
  const content = await db.content.create({
    data: {
      title: 'テスト作品',
      contentTypeId: 'manga',
      parentContentId: parentContentId ?? null
    }
  });

  const basePath = path.join(testDataDir, 'contents', 'other', String(content.id));
  const relPath = `contents/other/${content.id}`;

  fs.mkdirSync(basePath, { recursive: true });

  // staging にダミー画像を作成 → cbz 化（basePath 直下に content.cbz）
  const stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-stage-'));
  for (const name of imageNames) {
    fs.writeFileSync(path.join(stagingDir, name), `dummy:${name}`);
  }
  const tempFiles = imageNames.map((n) => ({ path: path.join(stagingDir, n), originalName: n }));
  await archiveImagesToCbz(basePath, tempFiles);

  const cbzPath = path.join(basePath, 'content.cbz');

  await db.content.update({ where: { id: content.id }, data: { path: relPath } });
  await db.contentFile.create({
    data: {
      contentId: content.id,
      fileIndex: 0,
      fileName: 'content.cbz',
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
        filePath: 'content.cbz',
        fileName: imageNames[i]
      }
    });
  }

  return { contentId: content.id, basePath, cbzPath, relPath };
}

/**
 * video コンテンツ＋独立ファイル群（cbz なし）をディスクに作成し DB レコードも用意するヘルパー。
 * 新構造: ファイルは basePath 直下（スロットサブフォルダなし）
 */
async function setupVideoContent(fileNames: string[]): Promise<{
  contentId: number;
  basePath: string;
  relPath: string;
}> {
  const content = await db.content.create({
    data: { title: 'テスト動画', contentTypeId: 'video' }
  });
  const basePath = path.join(testDataDir, 'contents', 'other', String(content.id));
  const relPath = `contents/other/${content.id}`;
  fs.mkdirSync(basePath, { recursive: true });

  const sorted = [...fileNames].sort((a, b) =>
    path.basename(a).localeCompare(path.basename(b), undefined, { numeric: true })
  );
  for (const name of sorted) {
    fs.writeFileSync(path.join(basePath, name), `dummy-video:${name}`);
  }
  for (let i = 0; i < sorted.length; i++) {
    await db.contentFile.create({
      data: { contentId: content.id, fileIndex: i, fileName: sorted[i], fileSize: BigInt(100) }
    });
  }
  await db.content.update({ where: { id: content.id }, data: { path: relPath } });
  return { contentId: content.id, basePath, relPath };
}

describe('rebuildContentInPlace — video（独立ファイル）部分削除', () => {
  it('#V0 先頭ファイル削除後に .frame-thumbs キャッシュが削除される（ズレバグ再現・回帰防止）', async () => {
    const { contentId, basePath, relPath } = await setupVideoContent(['a.mp4', 'b.mp4', 'c.mp4']);

    // rebuild 前に .frame-thumbs を人工的に作成（正常キャッシュ＋古いキャッシュを模擬）
    const cacheDir = path.join(basePath, '.frame-thumbs');
    fs.mkdirSync(cacheDir, { recursive: true });
    for (let i = 0; i < 3; i++) {
      fs.writeFileSync(path.join(cacheDir, `${i}_3000.webp`), `fake-frame-${i}`);
    }
    expect(fs.existsSync(cacheDir)).toBe(true);

    // a.mp4（fileIndex=0）を削除: b.mp4 → 0, c.mp4 → 1 に再採番
    await rebuildContentInPlace({
      contentId,
      keep: [
        { fileIndex: 1, entryName: null },
        { fileIndex: 2, entryName: null }
      ],
      stagingDir: path.join(testDataDir, '.staging', String(contentId), 'slot_0'),
      basePath,
      slotContentTypeId: 'video',
      db,
      dataDir: testDataDir,
      oldContentRelPath: relPath,
      selfUserId: TEST_USER_ID
    });

    // rebuild 後に .frame-thumbs ディレクトリごと消えていること
    expect(fs.existsSync(cacheDir)).toBe(false);
  });

  it(
    '#V1 中間ファイル削除: keep したファイルのみ残り b.mp4 がディスクから消え ' +
      'ContentFile が 2 行（a=0, c=1）に / モーメントの ms 保持・fileIndex シフト',
    async () => {
      // セットアップ: a.mp4(idx=0), b.mp4(idx=1), c.mp4(idx=2)
      const { contentId, basePath, relPath } = await setupVideoContent(['a.mp4', 'b.mp4', 'c.mp4']);

      // 各ファイルにブックマーク・注釈・進捗を作成（filePath = fileName）
      const bm_a = await db.contentBookmark.create({
        data: {
          userId: TEST_USER_ID,
          contentId,
          fileIndex: 0,
          positionStart: 1000,
          filePath: 'a.mp4'
        }
      });
      const bm_b = await db.contentBookmark.create({
        data: {
          userId: TEST_USER_ID,
          contentId,
          fileIndex: 1,
          positionStart: 2000,
          filePath: 'b.mp4'
        }
      });
      const bm_c = await db.contentBookmark.create({
        data: {
          userId: TEST_USER_ID,
          contentId,
          fileIndex: 2,
          positionStart: 3000,
          filePath: 'c.mp4'
        }
      });
      await db.contentAnnotation.create({
        data: { contentId, fileIndex: 0, entryIndex: 1000, filePath: 'a.mp4' }
      });
      await db.contentAnnotation.create({
        data: { contentId, fileIndex: 1, entryIndex: 2000, filePath: 'b.mp4' }
      });
      const ann_c = await db.contentAnnotation.create({
        data: { contentId, fileIndex: 2, entryIndex: 3000, filePath: 'c.mp4' }
      });
      await db.contentProgress.create({
        data: { userId: TEST_USER_ID, contentId, fileIndex: 0, position: 1000, filePath: 'a.mp4' }
      });
      await db.contentProgress.create({
        data: { userId: TEST_USER_ID, contentId, fileIndex: 1, position: 2000, filePath: 'b.mp4' }
      });
      await db.contentProgress.create({
        data: { userId: TEST_USER_ID, contentId, fileIndex: 2, position: 3000, filePath: 'c.mp4' }
      });

      // b.mp4（fileIndex=1）を削除: keep = [a.mp4, c.mp4]
      await rebuildContentInPlace({
        contentId,
        keep: [
          { fileIndex: 0, entryName: null },
          { fileIndex: 2, entryName: null }
        ],
        stagingDir: path.join(testDataDir, '.staging', String(contentId), 'slot_0'),
        basePath,
        slotContentTypeId: 'video',
        db,
        dataDir: testDataDir,
        oldContentRelPath: relPath,
        selfUserId: TEST_USER_ID
      });

      // ── ディスク上の確認 ──────────────────────────────────
      expect(fs.existsSync(path.join(basePath, 'a.mp4'))).toBe(true);
      expect(fs.existsSync(path.join(basePath, 'b.mp4'))).toBe(false); // 削除済み
      expect(fs.existsSync(path.join(basePath, 'c.mp4'))).toBe(true);

      // ── ContentFile ───────────────────────────────────────
      const cfs = await db.contentFile.findMany({
        where: { contentId },
        orderBy: { fileIndex: 'asc' }
      });
      expect(cfs).toHaveLength(2);
      expect(cfs[0]).toMatchObject({ fileIndex: 0, fileName: 'a.mp4' });
      expect(cfs[1]).toMatchObject({ fileIndex: 1, fileName: 'c.mp4' });

      // ── ブックマーク ─────────────────────────────────────
      const bookmarks = await db.contentBookmark.findMany({ where: { contentId } });
      expect(bookmarks.find((b) => b.id === bm_b.id)).toBeUndefined(); // b.mp4 分削除
      const a_bm = bookmarks.find((b) => b.id === bm_a.id)!;
      expect(a_bm.fileIndex).toBe(0);
      expect(a_bm.positionStart).toBe(1000); // ms 保持
      const c_bm = bookmarks.find((b) => b.id === bm_c.id)!;
      expect(c_bm.fileIndex).toBe(1); // 2 → 1 にシフト
      expect(c_bm.positionStart).toBe(3000); // ms 保持

      // ── 注釈 ─────────────────────────────────────────────
      const anns = await db.contentAnnotation.findMany({ where: { contentId } });
      const ann_a = anns.find((a) => a.fileIndex === 0)!;
      expect(ann_a.entryIndex).toBe(1000); // ms 保持
      expect(anns.find((a) => a.filePath === 'b.mp4')).toBeUndefined(); // b 分削除
      const ann_c_after = anns.find((a) => a.id === ann_c.id)!;
      expect(ann_c_after.fileIndex).toBe(1); // 2 → 1 にシフト
      expect(ann_c_after.entryIndex).toBe(3000); // ms 保持

      // ── 進捗 ─────────────────────────────────────────────
      const progs = await db.contentProgress.findMany({ where: { contentId } });
      expect(progs.find((p) => p.filePath === 'b.mp4')).toBeUndefined(); // b 分削除
      const prog_a = progs.find((p) => p.fileIndex === 0)!;
      expect(prog_a.position).toBe(1000); // ms 保持
      const prog_c = progs.find((p) => p.fileIndex === 1)!;
      expect(prog_c.position).toBe(3000); // ms 保持
    }
  );
});

// 描画マスタ（.meta/rendered）の掃除は作品種別に依らないので、独立ファイル格納の
// video の組み立てをそのまま使い、psd を 1 本混ぜて確かめる
describe('rebuildContentInPlace — 描画マスタの掃除', () => {
  it('#R1 削除したファイルの描画マスタは消え、残したファイルの分は残る', async () => {
    const { contentId, basePath, relPath } = await setupVideoContent(['a.psd', 'b.psd']);
    const psd = buildPsdBuffer({ width: 4, height: 3 });
    fs.writeFileSync(path.join(basePath, 'a.psd'), psd);
    fs.writeFileSync(path.join(basePath, 'b.psd'), psd);
    const keptMaster = await getRenderedImageMaster(path.join(basePath, 'a.psd'));
    const removedMaster = await getRenderedImageMaster(path.join(basePath, 'b.psd'));

    await rebuildContentInPlace({
      contentId,
      keep: [{ fileIndex: 0, entryName: null }],
      stagingDir: path.join(testDataDir, '.staging', String(contentId), 'slot_0'),
      basePath,
      slotContentTypeId: 'video',
      db,
      dataDir: testDataDir,
      oldContentRelPath: relPath,
      selfUserId: TEST_USER_ID
    });

    expect(fs.existsSync(keptMaster.absPath)).toBe(true);
    expect(fs.existsSync(removedMaster.absPath)).toBe(false);
  });
});

describe('rebuildContentInPlace — cbz（archive）バリアント', () => {
  it('#1 ページ削除: keep したエントリのみ cbz に残り content.path / ContentFile / imageMeta が更新される', async () => {
    const { contentId, basePath, relPath } = await setupContent([
      'p001.jpg',
      'p002.jpg',
      'p003.jpg'
    ]);

    await rebuildContentInPlace({
      contentId,
      keep: [
        { fileIndex: 0, entryName: 'p001.jpg' },
        { fileIndex: 0, entryName: 'p003.jpg' }
      ],
      stagingDir: path.join(testDataDir, '.staging', String(contentId), 'slot_0'), // 空 staging
      basePath,
      slotContentTypeId: 'manga',
      db,
      dataDir: testDataDir,
      oldContentRelPath: relPath,
      selfUserId: TEST_USER_ID
    });

    // cbz に p001.jpg, p003.jpg の 2 エントリのみ残る
    const updatedContent = await db.content.findUnique({ where: { id: contentId } });
    const cbzPath = path.join(testDataDir, updatedContent!.path!, 'content.cbz');
    const entries = await listCbzImageNames(cbzPath);
    expect(entries).toEqual(['p001.jpg', 'p003.jpg']);

    // ContentFile.length が 2 に更新
    const cf = await db.contentFile.findFirst({ where: { contentId } });
    expect(cf?.length).toBe(2);

    // imageMeta から p002.jpg が消え、p003.jpg の entryIndex が 1 に remap
    const metas = await db.imageMeta.findMany({ where: { contentId } });
    expect(metas.find((m) => m.fileName === 'p002.jpg')).toBeUndefined();
    const p003 = metas.find((m) => m.fileName === 'p003.jpg')!;
    expect(p003.entryIndex).toBe(1);
  });

  it('#2 ファイル追加（APPEND）: keep=全 + staging に新規ファイル → 末尾に追加される', async () => {
    const { contentId, basePath, relPath } = await setupContent(['p001.jpg', 'p002.jpg']);

    // staging に新規ページを置く
    const stagingDir = path.join(testDataDir, '.staging', String(contentId), 'slot_0');
    fs.mkdirSync(stagingDir, { recursive: true });
    fs.writeFileSync(path.join(stagingDir, 'p003.jpg'), 'dummy:p003');

    await rebuildContentInPlace({
      contentId,
      keep: [
        { fileIndex: 0, entryName: 'p001.jpg' },
        { fileIndex: 0, entryName: 'p002.jpg' }
      ],
      stagingDir,
      basePath,
      slotContentTypeId: 'manga',
      db,
      dataDir: testDataDir,
      oldContentRelPath: relPath,
      selfUserId: TEST_USER_ID
    });

    const updatedContent = await db.content.findUnique({ where: { id: contentId } });
    const cbzPath = path.join(testDataDir, updatedContent!.path!, 'content.cbz');
    const entries = await listCbzImageNames(cbzPath);
    expect(entries).toEqual(['p001.jpg', 'p002.jpg', 'p003.jpg']);

    const cf = await db.contentFile.findFirst({ where: { contentId } });
    expect(cf?.length).toBe(3);
  });

  it('#3 content.path が rebuildContentInPlace 後も content dir を指している', async () => {
    const { contentId, basePath, relPath } = await setupContent(['p001.jpg', 'p002.jpg']);

    const before = await db.content.findUnique({ where: { id: contentId } });
    expect(before!.path).toBe(relPath);

    await rebuildContentInPlace({
      contentId,
      keep: [{ fileIndex: 0, entryName: 'p001.jpg' }],
      stagingDir: path.join(testDataDir, '.staging-empty'),
      basePath,
      slotContentTypeId: 'manga',
      db,
      dataDir: testDataDir,
      oldContentRelPath: relPath,
      selfUserId: TEST_USER_ID
    });

    const after = await db.content.findUnique({ where: { id: contentId } });
    // path が content dir を指している（スロットサブフォルダなし）
    expect(after!.path).toBe(relPath);
  });
});
