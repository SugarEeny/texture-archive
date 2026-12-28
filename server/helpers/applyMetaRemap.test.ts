// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createDb, type PrismaClient } from './prismaClient';
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs/promises';
import { applyMetaRemap } from './applyMetaRemap';
import type { RebuildLayout } from './slotRebuild';
import { ensureTestUser, TEST_USER_ID } from '../test/stubAuth';
import { buildPsdBuffer } from '../test/fixtures/psdFixtures';

const testDbPath = path.resolve(__dirname, '../../prisma/test10.db');
const db = createDb(`file:${testDbPath}`);

/** 使い回す一時 savedPath（newPages.length === 0 なら参照されない） */
let tmpDir: string;

beforeEach(async () => {
  // ContentProgress / ContentBookmark の userId FK が参照する users 行を用意する
  await ensureTestUser(db);
  tmpDir = os.tmpdir();

  await db.contentAnnotationTag.deleteMany();
  await db.contentAnnotation.deleteMany();
  await db.contentPageAttribute.deleteMany();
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
});

afterEach(async () => {
  await db.contentAnnotationTag.deleteMany();
  await db.contentAnnotation.deleteMany();
  await db.contentPageAttribute.deleteMany();
  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.contentProgress.deleteMany();
  await db.contentBookmark.deleteMany();
  await db.content.deleteMany();
});

async function createContent(): Promise<number> {
  const c = await db.content.create({
    data: { title: 'test', contentTypeId: 'manga' }
  });
  return c.id;
}

async function seedImageMeta(
  contentId: number,
  pages: { entryIndex: number; fileName: string }[]
): Promise<void> {
  for (const p of pages) {
    await db.imageMeta.create({
      data: {
        contentId,
        fileIndex: 0,
        entryIndex: p.entryIndex,
        filePath: '1.cbz',
        fileName: p.fileName,
        pHash64: '0'.repeat(16),
        pHash256: '0'.repeat(64)
      }
    });
  }
}

function keptLayout(
  pages: { oldFileName: string; newEntryIndex: number }[],
  cbzName = '1.cbz'
): RebuildLayout {
  return pages.map((p, i) => ({
    pageNumber: i + 1,
    fileIndex: 0,
    entryIndex: p.newEntryIndex,
    newFilePath: cbzName,
    newFileName: p.oldFileName,
    source: { kind: 'kept' as const, oldFilePath: cbzName, oldFileName: p.oldFileName }
  }));
}

async function seedProgress(
  contentId: number,
  rows: { fileIndex: number; filePath: string }[]
): Promise<void> {
  for (const r of rows) {
    await db.contentProgress.create({
      data: {
        userId: TEST_USER_ID,
        contentId,
        fileIndex: r.fileIndex,
        position: r.fileIndex + 1,
        filePath: r.filePath,
        fileName: null
      }
    });
  }
}

function filesKeptLayout(pages: { oldFilePath: string; fileIndex: number }[]): RebuildLayout {
  return pages.map((p) => ({
    pageNumber: p.fileIndex + 1,
    fileIndex: p.fileIndex,
    entryIndex: null,
    newFilePath: p.oldFilePath,
    newFileName: null,
    source: { kind: 'kept' as const, oldFilePath: p.oldFilePath, oldFileName: null }
  }));
}

describe('applyProgressRemap（2 段階 update）', () => {
  it('下方シフト（先頭削除）: b:1→0 が残存 a@0 に衝突せず P2002 が発生しない', async () => {
    // a@0, b@1, c@2 → a 削除 → b@0, c@1
    // 単段階だと「b:1→0」が削除前の a@0 と衝突して P2002
    const contentId = await createContent();
    await seedProgress(contentId, [
      { fileIndex: 0, filePath: 'a.jpg' },
      { fileIndex: 1, filePath: 'b.jpg' },
      { fileIndex: 2, filePath: 'c.jpg' }
    ]);

    const layout = filesKeptLayout([
      { oldFilePath: 'b.jpg', fileIndex: 0 },
      { oldFilePath: 'c.jpg', fileIndex: 1 }
    ]);

    await expect(applyMetaRemap(contentId, layout, tmpDir, db)).resolves.toBeUndefined();

    const rows = await db.contentProgress.findMany({
      where: { contentId },
      orderBy: { fileIndex: 'asc' }
    });
    expect(rows).toHaveLength(2);
    expect(rows[0].filePath).toBe('b.jpg');
    expect(rows[0].fileIndex).toBe(0);
    expect(rows[1].filePath).toBe('c.jpg');
    expect(rows[1].fileIndex).toBe(1);
  });

  it('上方シフト（先頭挿入）: a:0→1 が残存 b@1 に衝突せず P2002 が発生しない', async () => {
    // a@0, b@1 → 先頭に new が入り a@1, b@2 になる
    // 単段階だと「a:0→1」が b@1 と衝突して P2002
    const contentId = await createContent();
    await seedProgress(contentId, [
      { fileIndex: 0, filePath: 'a.jpg' },
      { fileIndex: 1, filePath: 'b.jpg' }
    ]);

    const layout = filesKeptLayout([
      { oldFilePath: 'a.jpg', fileIndex: 1 },
      { oldFilePath: 'b.jpg', fileIndex: 2 }
    ]);

    await expect(applyMetaRemap(contentId, layout, tmpDir, db)).resolves.toBeUndefined();

    const rows = await db.contentProgress.findMany({
      where: { contentId },
      orderBy: { fileIndex: 'asc' }
    });
    expect(rows).toHaveLength(2);
    expect(rows[0].filePath).toBe('a.jpg');
    expect(rows[0].fileIndex).toBe(1);
    expect(rows[1].filePath).toBe('b.jpg');
    expect(rows[1].fileIndex).toBe(2);
  });

  it('progress 無しの場合は no-op', async () => {
    const contentId = await createContent();
    const layout = filesKeptLayout([{ oldFilePath: 'a.jpg', fileIndex: 0 }]);
    await expect(applyMetaRemap(contentId, layout, tmpDir, db)).resolves.toBeUndefined();
    const rows = await db.contentProgress.findMany({ where: { contentId } });
    expect(rows).toHaveLength(0);
  });
});

/**
 * imageMeta.deleteMany を強制 reject させる Proxy クライアント。
 * - トップレベル (Promise.all 時代の db 直参照) でも throw する
 * - $transaction のコールバック引数 tx でも throw する（tx 化後の RED→GREEN 検証用）
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- Proxy による動的プロパティ横取りが本質のため any を許容 */
function createFaultyDb(realDb: PrismaClient): PrismaClient {
  function wrap(client: any): any {
    return new Proxy(client, {
      get(target: any, prop: string | symbol) {
        if (prop === 'imageMeta') {
          return new Proxy(target.imageMeta, {
            get(t: any, p: string | symbol) {
              if (p === 'deleteMany') {
                return () => Promise.reject(new Error('💥 injected: imageMeta.deleteMany'));
              }
              const v = t[p];
              return typeof v === 'function' ? v.bind(t) : v;
            }
          });
        }
        if (prop === '$transaction') {
          // $transaction コールバックに渡される tx にも同じ fault を注入する
          return (cb: (tx: any) => Promise<unknown>, opts?: unknown) =>
            realDb.$transaction((tx: any) => cb(wrap(tx)), opts as never);
        }
        const v = target[prop];
        return typeof v === 'function' ? v.bind(target) : v;
      }
    });
  }
  return wrap(realDb) as PrismaClient;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

describe('applyMetaRemap（トランザクション原子性）', () => {
  it('imageMeta 操作が失敗した場合、進捗の更新もロールバックされる（クロステーブル原子性）', async () => {
    const contentId = await createContent();

    // 進捗を position: 99 で seed（layout では pageNumber: 1 に更新されるはず）
    await db.contentProgress.create({
      data: {
        userId: TEST_USER_ID,
        contentId,
        fileIndex: 0,
        position: 99,
        filePath: '1.cbz',
        fileName: 'A.jpg'
      }
    });
    // imageMeta: A は kept、B は非マッチ（deletes に入り deleteMany が呼ばれる）
    await seedImageMeta(contentId, [
      { entryIndex: 0, fileName: 'A.jpg' },
      { entryIndex: 1, fileName: 'B.jpg' } // layout に無い → deletes → deleteMany 呼び出し
    ]);

    // A.jpg のみ kept、B.jpg は非マッチ → imageMeta.deleteMany が呼ばれる
    const layout = keptLayout([{ oldFileName: 'A.jpg', newEntryIndex: 0 }]);

    const faultyDb = createFaultyDb(db);

    // applyMetaRemap は imageMeta.deleteMany で throw するはず
    await expect(applyMetaRemap(contentId, layout, tmpDir, faultyDb)).rejects.toThrow();

    // 進捗は 99 のまま（ロールバックされている）
    // ─ 旧 Promise.all 実装: progress.update() がコミット済みで 99→1 → このアサートは FAIL（RED）
    // ─ 新 $transaction 実装: tx ロールバックで 99 維持             → このアサートは PASS（GREEN）
    const prog = await db.contentProgress.findFirst({ where: { contentId } });
    expect(prog?.position).toBe(99);
  });
});

describe('applyImageMetaRemap（2 段階 update）', () => {
  it('上方シフト: 挿入で kept ページが押し上げられても P2002 が発生しない', async () => {
    // A@0, B@1, C@2 → A@0, B@2, C@3（中間 gap = 新規ページが入ることを想定）
    // 旧実装: B:1→2 が C@2 に衝突して P2002
    const contentId = await createContent();
    await seedImageMeta(contentId, [
      { entryIndex: 0, fileName: 'A.jpg' },
      { entryIndex: 1, fileName: 'B.jpg' },
      { entryIndex: 2, fileName: 'C.jpg' }
    ]);

    const layout: RebuildLayout = keptLayout([
      { oldFileName: 'A.jpg', newEntryIndex: 0 },
      { oldFileName: 'B.jpg', newEntryIndex: 2 },
      { oldFileName: 'C.jpg', newEntryIndex: 3 }
    ]);

    // 修正後はエラーなし
    await expect(applyMetaRemap(contentId, layout, tmpDir, db)).resolves.toBeUndefined();

    const metas = await db.imageMeta.findMany({ where: { contentId } });
    expect(metas).toHaveLength(3);
    const byName = Object.fromEntries(metas.map((m) => [m.fileName, m.entryIndex]));
    expect(byName['A.jpg']).toBe(0);
    expect(byName['B.jpg']).toBe(2);
    expect(byName['C.jpg']).toBe(3);
  });

  it('逆順（下方シフト）: 中間削除で後続ページが詰まる', async () => {
    // A@0, B@1, C@2 → A@0, C@1（B 削除）
    const contentId = await createContent();
    await seedImageMeta(contentId, [
      { entryIndex: 0, fileName: 'A.jpg' },
      { entryIndex: 1, fileName: 'B.jpg' },
      { entryIndex: 2, fileName: 'C.jpg' }
    ]);

    const layout: RebuildLayout = keptLayout([
      { oldFileName: 'A.jpg', newEntryIndex: 0 },
      { oldFileName: 'C.jpg', newEntryIndex: 1 }
    ]);

    await expect(applyMetaRemap(contentId, layout, tmpDir, db)).resolves.toBeUndefined();

    const metas = await db.imageMeta.findMany({ where: { contentId } });
    expect(metas).toHaveLength(2); // B が削除される
    const byName = Object.fromEntries(metas.map((m) => [m.fileName, m.entryIndex]));
    expect(byName['A.jpg']).toBe(0);
    expect(byName['C.jpg']).toBe(1);
    expect(byName['B.jpg']).toBeUndefined();
  });

  it('同一ターゲット collapse: 2倍化 cbz の同名 imageMeta 2 行を自己修復する', async () => {
    // 破損状態: p001.jpg が 2 行（entryIndex=0, entryIndex=1）存在
    // layout: kept p001@0（1 エントリのみ）
    const contentId = await createContent();
    // 2 行 seed — @@unique は (contentId, fileIndex, entryIndex) なので 0 と 1 は問題なく挿入できる
    await seedImageMeta(contentId, [
      { entryIndex: 0, fileName: 'p001.jpg' },
      { entryIndex: 1, fileName: 'p001.jpg' } // 破損: 同名が 2 行
    ]);

    const layout: RebuildLayout = keptLayout([{ oldFileName: 'p001.jpg', newEntryIndex: 0 }]);

    await expect(applyMetaRemap(contentId, layout, tmpDir, db)).resolves.toBeUndefined();

    const metas = await db.imageMeta.findMany({ where: { contentId } });
    // 2倍化 2 行が 1 行に collapse される
    expect(metas).toHaveLength(1);
    expect(metas[0].entryIndex).toBe(0);
    expect(metas[0].fileName).toBe('p001.jpg');
  });

  it('全削除（keep = 空）: imageMeta が全て削除される', async () => {
    const contentId = await createContent();
    await seedImageMeta(contentId, [
      { entryIndex: 0, fileName: 'A.jpg' },
      { entryIndex: 1, fileName: 'B.jpg' }
    ]);

    // layout が全て new ページ（保持なし）
    const layout: RebuildLayout = [
      {
        pageNumber: 1,
        fileIndex: 0,
        entryIndex: 0,
        newFilePath: '1.cbz',
        newFileName: 'new.jpg',
        source: { kind: 'new', stagingName: 'new.jpg' }
      }
    ];

    // cbz が存在しないためキャッシュ読み込みは失敗するが、関数自体は throw しない
    await expect(applyMetaRemap(contentId, layout, tmpDir, db)).resolves.toBeUndefined();

    const metas = await db.imageMeta.findMany({ where: { contentId } });
    // 旧行はすべて削除される（新規分は cbz が無いので追加されない）
    expect(metas).toHaveLength(0);
  });
});

// ── computeNewPageImageMetas（files モード・psd）────────────────────────────

describe('computeNewPageImageMetas（files モード）', () => {
  let psdTmpDir: string;

  beforeEach(async () => {
    psdTmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-applyMetaRemap-psd-'));
  });

  afterEach(async () => {
    await fs.rm(psdTmpDir, { recursive: true, force: true });
  });

  it('files モードで追加した psd に ImageMeta が付く（描画マスタの寸法で計算される）', async () => {
    const contentId = await createContent();
    await fs.writeFile(path.join(psdTmpDir, 'new.psd'), buildPsdBuffer({ width: 6, height: 4 }));

    const layout: RebuildLayout = [
      {
        pageNumber: 1,
        fileIndex: 0,
        entryIndex: null,
        newFilePath: 'new.psd',
        newFileName: null,
        source: { kind: 'new', stagingName: 'new.psd' }
      }
    ];

    await expect(applyMetaRemap(contentId, layout, psdTmpDir, db)).resolves.toBeUndefined();

    const metas = await db.imageMeta.findMany({ where: { contentId } });
    expect(metas).toHaveLength(1);
    expect(metas[0].filePath).toBe('new.psd');
    expect(metas[0].width).toBe(6);
    expect(metas[0].height).toBe(4);
  });

  // 編集で壊れた psd を 1 枚足しても再構築ごと失敗させない（登録時の genSavedImages と同じ扱い）
  it('描画できない psd は飛ばし、同じ回の他のページには ImageMeta を付ける', async () => {
    const contentId = await createContent();
    await fs.writeFile(path.join(psdTmpDir, 'a.psd'), Buffer.from('not a psd'));
    await fs.writeFile(path.join(psdTmpDir, 'b.psd'), buildPsdBuffer({ width: 6, height: 4 }));

    const layout: RebuildLayout = ['a.psd', 'b.psd'].map((name, i) => ({
      pageNumber: i + 1,
      fileIndex: i,
      entryIndex: null,
      newFilePath: name,
      newFileName: null,
      source: { kind: 'new', stagingName: name }
    }));

    await expect(applyMetaRemap(contentId, layout, psdTmpDir, db)).resolves.toBeUndefined();

    const metas = await db.imageMeta.findMany({ where: { contentId } });
    expect(metas.map((m) => m.filePath)).toEqual(['b.psd']);
  });
});

// ── 動画モーメントリマップ（contentTypeId='video'）────────────────────────────

describe('applyMetaRemap / video contentTypeId', () => {
  it('ファイル削除時: 削除ファイルの注釈/進捗が消え、kept は ms 保持で fileIndex が詰まる', async () => {
    // 準備: video contentType を追加
    await db.contentType.upsert({
      where: { id: 'video' },
      create: { id: 'video', name: '動画' },
      update: {}
    });

    const content = await db.content.create({
      data: { title: 'test-video', contentTypeId: 'video' }
    });
    const contentId = content.id;

    // ファイル 3 本: a.mp4(0), b.mp4(1), c.mp4(2)
    await db.contentFile.createMany({
      data: [
        { contentId, fileIndex: 0, fileName: 'a.mp4', length: 10000 },
        { contentId, fileIndex: 1, fileName: 'b.mp4', length: 20000 },
        { contentId, fileIndex: 2, fileName: 'c.mp4', length: 30000 }
      ]
    });

    // ブックマーク: a(0,2000), b(1,5000), c(2,8000)
    await db.contentBookmark.createMany({
      data: [
        { userId: TEST_USER_ID, contentId, fileIndex: 0, positionStart: 2000, filePath: 'a.mp4' },
        { userId: TEST_USER_ID, contentId, fileIndex: 1, positionStart: 5000, filePath: 'b.mp4' },
        { userId: TEST_USER_ID, contentId, fileIndex: 2, positionStart: 8000, filePath: 'c.mp4' }
      ]
    });

    // 注釈: a(0,2000), c(2,8000)
    await db.contentAnnotation.createMany({
      data: [
        { contentId, fileIndex: 0, entryIndex: 2000, filePath: 'a.mp4' },
        { contentId, fileIndex: 2, entryIndex: 8000, filePath: 'c.mp4' }
      ]
    });

    // 進捗: a(0), b(1), c(2)
    await db.contentProgress.createMany({
      data: [
        { userId: TEST_USER_ID, contentId, fileIndex: 0, position: 1500, filePath: 'a.mp4' },
        { userId: TEST_USER_ID, contentId, fileIndex: 1, position: 3000, filePath: 'b.mp4' },
        { userId: TEST_USER_ID, contentId, fileIndex: 2, position: 7000, filePath: 'c.mp4' }
      ]
    });

    // b.mp4 を削除: a(→0), c(→1) の layout
    const layout: RebuildLayout = [
      {
        pageNumber: 1,
        fileIndex: 0,
        entryIndex: null,
        newFilePath: 'a.mp4',
        newFileName: null,
        source: { kind: 'kept', oldFilePath: 'a.mp4', oldFileName: null }
      },
      {
        pageNumber: 2,
        fileIndex: 1,
        entryIndex: null,
        newFilePath: 'c.mp4',
        newFileName: null,
        source: { kind: 'kept', oldFilePath: 'c.mp4', oldFileName: null }
      }
    ];

    await applyMetaRemap(contentId, layout, tmpDir, db, 'video');

    // ブックマークは bookmarkCarry の担当なので、ここでは触らない（3 件のまま）
    expect(await db.contentBookmark.count({ where: { contentId } })).toBe(3);

    // 注釈: b はなかったので a と c。c の fileIndex が 2→1。entryIndex(ms) は保持。
    const anns = await db.contentAnnotation.findMany({
      where: { contentId },
      orderBy: { fileIndex: 'asc' }
    });
    expect(anns).toHaveLength(2);
    expect(anns[0].filePath).toBe('a.mp4');
    expect(anns[0].fileIndex).toBe(0);
    expect(anns[0].entryIndex).toBe(2000); // ms 保持
    expect(anns[1].filePath).toBe('c.mp4');
    expect(anns[1].fileIndex).toBe(1);
    expect(anns[1].entryIndex).toBe(8000); // ms 保持

    // 進捗: b が消え、a と c が残る。c の fileIndex が 2→1。ms(position) 保持。
    const progs = await db.contentProgress.findMany({
      where: { contentId },
      orderBy: { fileIndex: 'asc' }
    });
    expect(progs).toHaveLength(2);
    expect(progs[0].filePath).toBe('a.mp4');
    expect(progs[0].fileIndex).toBe(0);
    expect(progs[0].position).toBe(1500); // ms 保持
    expect(progs[1].filePath).toBe('c.mp4');
    expect(progs[1].fileIndex).toBe(1);
    expect(progs[1].position).toBe(7000); // ms 保持
  });
});

// ── contentAnnotation remap ──────────────────────────────────────────────

async function seedPageAnnotation(
  contentId: number,
  pages: { entryIndex: number; fileName: string; score?: number }[]
): Promise<void> {
  for (const p of pages) {
    await db.contentAnnotation.create({
      data: {
        contentId,
        fileIndex: 0,
        entryIndex: p.entryIndex,
        filePath: '1.cbz',
        fileName: p.fileName,
        score: p.score ?? null
      }
    });
  }
}

describe('applyPageAnnotationRemap', () => {
  it('kept ページ: entryIndex が新値に更新される', async () => {
    const contentId = await createContent();
    await seedPageAnnotation(contentId, [
      { entryIndex: 0, fileName: 'A.jpg', score: 4 },
      { entryIndex: 1, fileName: 'B.jpg', score: 3 }
    ]);

    const layout = keptLayout([
      { oldFileName: 'A.jpg', newEntryIndex: 0 },
      { oldFileName: 'B.jpg', newEntryIndex: 2 } // B がずれる
    ]);

    await expect(applyMetaRemap(contentId, layout, tmpDir, db)).resolves.toBeUndefined();

    const anns = await db.contentAnnotation.findMany({ where: { contentId } });
    expect(anns).toHaveLength(2);
    const byName = Object.fromEntries(anns.map((a) => [a.fileName, a.entryIndex]));
    expect(byName['A.jpg']).toBe(0);
    expect(byName['B.jpg']).toBe(2);
  });

  it('削除ページの注釈は除去される', async () => {
    const contentId = await createContent();
    await seedPageAnnotation(contentId, [
      { entryIndex: 0, fileName: 'A.jpg', score: 5 },
      { entryIndex: 1, fileName: 'B.jpg', score: 2 } // B は layout に無い → 削除
    ]);

    const layout = keptLayout([{ oldFileName: 'A.jpg', newEntryIndex: 0 }]);

    await expect(applyMetaRemap(contentId, layout, tmpDir, db)).resolves.toBeUndefined();

    const anns = await db.contentAnnotation.findMany({ where: { contentId } });
    expect(anns).toHaveLength(1);
    expect(anns[0].fileName).toBe('A.jpg');
  });

  it('上方シフトで UniqueConstraint 衝突が起きない', async () => {
    // A@0, B@1 → A@1, B@2（先頭に new ページが挿入）
    const contentId = await createContent();
    await seedPageAnnotation(contentId, [
      { entryIndex: 0, fileName: 'A.jpg', score: 4 },
      { entryIndex: 1, fileName: 'B.jpg', score: 3 }
    ]);

    const layout = keptLayout([
      { oldFileName: 'A.jpg', newEntryIndex: 1 },
      { oldFileName: 'B.jpg', newEntryIndex: 2 }
    ]);

    await expect(applyMetaRemap(contentId, layout, tmpDir, db)).resolves.toBeUndefined();

    const anns = await db.contentAnnotation.findMany({ where: { contentId } });
    expect(anns).toHaveLength(2);
    const byName = Object.fromEntries(anns.map((a) => [a.fileName, a.entryIndex]));
    expect(byName['A.jpg']).toBe(1);
    expect(byName['B.jpg']).toBe(2);
  });

  it('注釈が無い場合は no-op', async () => {
    const contentId = await createContent();
    const layout = keptLayout([{ oldFileName: 'A.jpg', newEntryIndex: 0 }]);
    await expect(applyMetaRemap(contentId, layout, tmpDir, db)).resolves.toBeUndefined();
    const anns = await db.contentAnnotation.findMany({ where: { contentId } });
    expect(anns).toHaveLength(0);
  });
});

// ── contentPageAttribute remap（ComicInfo <Page> 相当）────────────────────────

async function seedPageAttribute(
  contentId: number,
  pages: {
    entryIndex: number;
    fileName: string;
    type?: string;
    doublePage?: boolean;
    bookmark?: string;
  }[]
): Promise<void> {
  for (const p of pages) {
    await db.contentPageAttribute.create({
      data: {
        contentId,
        fileIndex: 0,
        entryIndex: p.entryIndex,
        filePath: '1.cbz',
        fileName: p.fileName,
        type: p.type ?? null,
        doublePage: p.doublePage ?? null,
        bookmark: p.bookmark ?? null
      }
    });
  }
}

describe('applyPageAttributeRemap', () => {
  it('kept ページ: entryIndex が新値に更新され、type/doublePage/bookmark は保持される', async () => {
    const contentId = await createContent();
    await seedPageAttribute(contentId, [
      { entryIndex: 0, fileName: 'A.jpg', type: 'FrontCover' },
      { entryIndex: 1, fileName: 'B.jpg', bookmark: '第一章' }
    ]);

    const layout = keptLayout([
      { oldFileName: 'A.jpg', newEntryIndex: 0 },
      { oldFileName: 'B.jpg', newEntryIndex: 2 } // B がずれる
    ]);

    await expect(applyMetaRemap(contentId, layout, tmpDir, db)).resolves.toBeUndefined();

    const attrs = await db.contentPageAttribute.findMany({ where: { contentId } });
    expect(attrs).toHaveLength(2);
    const byName = Object.fromEntries(attrs.map((a) => [a.fileName, a]));
    expect(byName['A.jpg'].entryIndex).toBe(0);
    expect(byName['A.jpg'].type).toBe('FrontCover');
    expect(byName['B.jpg'].entryIndex).toBe(2);
    expect(byName['B.jpg'].bookmark).toBe('第一章');
  });

  it('削除ページの属性は除去される', async () => {
    const contentId = await createContent();
    await seedPageAttribute(contentId, [
      { entryIndex: 0, fileName: 'A.jpg', type: 'Story' },
      { entryIndex: 1, fileName: 'B.jpg', type: 'Story' } // layout に無い → 削除
    ]);

    const layout = keptLayout([{ oldFileName: 'A.jpg', newEntryIndex: 0 }]);

    await expect(applyMetaRemap(contentId, layout, tmpDir, db)).resolves.toBeUndefined();

    const attrs = await db.contentPageAttribute.findMany({ where: { contentId } });
    expect(attrs).toHaveLength(1);
    expect(attrs[0].fileName).toBe('A.jpg');
  });

  it('同一ターゲットへ畳まれても unique 衝突しない（先頭優先で collapse）', async () => {
    // 破損状態: p001.jpg が 2 行（entryIndex=0, entryIndex=1）存在
    const contentId = await createContent();
    await seedPageAttribute(contentId, [
      { entryIndex: 0, fileName: 'p001.jpg', type: 'FrontCover' },
      { entryIndex: 1, fileName: 'p001.jpg', type: 'Story' } // 破損: 同名が2行
    ]);

    const layout = keptLayout([{ oldFileName: 'p001.jpg', newEntryIndex: 0 }]);

    await expect(applyMetaRemap(contentId, layout, tmpDir, db)).resolves.toBeUndefined();

    const attrs = await db.contentPageAttribute.findMany({ where: { contentId } });
    expect(attrs).toHaveLength(1);
    expect(attrs[0].entryIndex).toBe(0);
    expect(attrs[0].type).toBe('FrontCover'); // 先頭優先で collapse
  });

  it('属性が無い場合は no-op', async () => {
    const contentId = await createContent();
    const layout = keptLayout([{ oldFileName: 'A.jpg', newEntryIndex: 0 }]);
    await expect(applyMetaRemap(contentId, layout, tmpDir, db)).resolves.toBeUndefined();
    const attrs = await db.contentPageAttribute.findMany({ where: { contentId } });
    expect(attrs).toHaveLength(0);
  });
});

// ────────────────────────────────────────────
// userId でスコープしてはいけない箇所の回帰検知
// ────────────────────────────────────────────

describe('remap は全ユーザーの進捗・ブックマークを対象にする', () => {
  const USER_B = 'remap-user-b';

  beforeEach(async () => {
    await ensureTestUser(db, USER_B);
  });

  // ファイル差し替えに伴う整合処理は「作品」単位の操作であり、操作者の
  // 進捗だけリマップすると他ユーザーの進捗が古い fileIndex を指したまま壊れる。
  // 誤って userId スコープを入れた場合にここで落ちる
  it('2ユーザー分の進捗が両方リマップされる', async () => {
    const contentId = await createContent();
    await seedProgress(contentId, [
      { fileIndex: 0, filePath: 'a.jpg' },
      { fileIndex: 1, filePath: 'b.jpg' }
    ]);
    // 同じ作品にユーザーB の進捗も作る
    await db.contentProgress.create({
      data: { userId: USER_B, contentId, fileIndex: 1, position: 100, filePath: 'b.jpg' }
    });

    const layout = filesKeptLayout([{ oldFilePath: 'b.jpg', fileIndex: 0 }]);
    await applyMetaRemap(contentId, layout, tmpDir, db);

    const mine = await db.contentProgress.findFirst({
      where: { contentId, userId: TEST_USER_ID }
    });
    const theirs = await db.contentProgress.findFirst({ where: { contentId, userId: USER_B } });
    expect(mine?.fileIndex).toBe(0);
    expect(theirs?.fileIndex).toBe(0);
  });
});
