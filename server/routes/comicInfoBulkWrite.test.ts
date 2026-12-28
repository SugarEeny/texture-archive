// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import * as fs from 'fs';
import * as os from 'os';
import path from 'path';
import { ZipArchive } from 'archiver';
import { createTestDb } from '../test/createTestApp';
import { errorHandler } from '../middleware/errorHandler';
import { stubAuth, ensureTestUser } from '../test/stubAuth';
import { BackgroundTaskRegistry } from '../helpers/backgroundTasks/taskRegistry';
import { COMIC_INFO_BULK_WRITE_TASK_ID } from '../helpers/comicInfo/runComicInfoBulkWrite';
import { resetComicInfoCacheForTest } from '../helpers/comicInfo/comicInfoReader';
import { createComicInfoBulkWriteRouter } from './comicInfoBulkWrite';

const db = createTestDb('test155.db');

let dataDir: string;
let app: express.Application;
let registry: BackgroundTaskRegistry;

async function buildCbz(
  destPath: string,
  entries: { name: string; buffer: Buffer }[]
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const out = fs.createWriteStream(destPath);
    const archive = new ZipArchive({ zlib: { level: 0 } });
    out.on('close', () => resolve());
    archive.on('error', reject);
    archive.pipe(out);
    for (const e of entries) archive.append(e.buffer, { name: e.name });
    archive.finalize();
  });
}

/** dataDir 配下に cbz を配置する。fileName は createMangaContent の既定と揃える */
async function placeCbz(
  relDir: string,
  imageCount: number,
  opts: { xml?: string; fileName?: string } = {}
): Promise<void> {
  const dir = path.join(dataDir, relDir);
  fs.mkdirSync(dir, { recursive: true });
  const entries = Array.from({ length: imageCount }, (_, i) => ({
    name: `${String(i + 1).padStart(3, '0')}.jpg`,
    buffer: Buffer.from(`image-${i}`)
  }));
  if (opts.xml !== undefined) {
    entries.unshift({ name: 'ComicInfo.xml', buffer: Buffer.from(opts.xml, 'utf8') });
  }
  await buildCbz(path.join(dir, opts.fileName ?? '1.cbz'), entries);
}

async function createMangaContent(opts: {
  title: string;
  relDir: string;
  length?: number;
  fileName?: string;
  comicInfoWrittenHash?: string | null;
}): Promise<number> {
  const content = await db.content.create({
    data: {
      title: opts.title,
      contentTypeId: 'manga',
      path: opts.relDir,
      comicInfoWrittenHash: opts.comicInfoWrittenHash ?? null,
      contentFiles: {
        create: [{ fileIndex: 0, fileName: opts.fileName ?? '1.cbz', length: opts.length ?? 3 }]
      }
    }
  });
  return content.id;
}

function makeApp(role: 'admin' | 'user' = 'admin'): express.Application {
  const a = express();
  a.use(express.json());
  a.use(stubAuth({ role }));
  a.use('/api', createComicInfoBulkWriteRouter(db, dataDir, registry));
  a.use(errorHandler);
  return a;
}

/** タスクが終わるまで待つ。走査は 202 のあと裏で走る */
async function waitForTask(): Promise<void> {
  for (let i = 0; i < 200; i++) {
    if (registry.get(COMIC_INFO_BULK_WRITE_TASK_ID)?.status !== 'running') return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('タスクが終わりませんでした');
}

beforeEach(async () => {
  resetComicInfoCacheForTest();
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-comicinfo-bulk-route-'));
  await ensureTestUser(db);
  registry = new BackgroundTaskRegistry();
  app = makeApp();

  await db.contentFile.deleteMany();
  await db.content.deleteMany();
  for (const [id, name] of [
    ['manga', '漫画'],
    ['cg', 'CG集'],
    ['video', '動画']
  ] as const) {
    await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
  }
});

afterEach(() => {
  if (fs.existsSync(dataDir)) fs.rmSync(dataDir, { recursive: true, force: true });
});

afterAll(async () => {
  await db.$disconnect();
});

describe('GET /api/comic-info/bulk-write', () => {
  it('候補の件数と代表タイトル（新しい順・先頭5件）を返す', async () => {
    await createMangaContent({ title: '未読A', relDir: 'a' });
    await createMangaContent({ title: '未読B', relDir: 'b' });
    // PDF は対象外（disk 上に実体を置かなくても DB 上の判定だけで弾かれる）
    await createMangaContent({ title: 'PDF', relDir: 'c', fileName: 'book.pdf' });
    await db.content.create({
      data: {
        title: '動画',
        contentTypeId: 'video',
        path: 'v',
        contentFiles: { create: [{ fileIndex: 0, fileName: 'v.mp4', length: 60000 }] }
      }
    });

    const res = await request(app).get('/api/comic-info/bulk-write');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total: 2, pendingTotal: 2, alreadyWrittenTotal: 0 });
    // 後に作成した方が id が大きく先に出る（新しい順）
    expect(res.body.sampleTitles).toEqual(['未読B', '未読A']);
  });

  it('先頭 5 件までに切り詰める', async () => {
    for (let i = 0; i < 7; i++) {
      await createMangaContent({ title: `作品${i}`, relDir: `d${i}` });
    }
    const res = await request(app).get('/api/comic-info/bulk-write');
    expect(res.body.total).toBe(7);
    expect(res.body.sampleTitles).toHaveLength(5);
  });

  it('非 admin は 403', async () => {
    const res = await request(makeApp('user')).get('/api/comic-info/bulk-write');
    expect(res.status).toBe(403);
  });
});

describe('POST /api/comic-info/bulk-write', () => {
  it('202 を返し、タスク完了後に cbz へ書き込まれ comicInfoWrittenHash が入る', async () => {
    const id = await createMangaContent({ title: '未読A', relDir: 'a' });
    await placeCbz('a', 3);

    const res = await request(app)
      .post('/api/comic-info/bulk-write')
      .send({ mode: 'pending', overwriteForeign: false });
    expect(res.status).toBe(202);
    expect(res.body.task).toMatchObject({ id: COMIC_INFO_BULK_WRITE_TASK_ID, status: 'running' });

    await waitForTask();

    const after = await db.content.findUnique({
      where: { id },
      select: { comicInfoWrittenHash: true }
    });
    expect(after?.comicInfoWrittenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('limit を指定するとその件数だけ処理する（新しい順）', async () => {
    const idA = await createMangaContent({ title: 'A', relDir: 'a' });
    const idB = await createMangaContent({ title: 'B', relDir: 'b' });
    await placeCbz('a', 3);
    await placeCbz('b', 3);

    await request(app)
      .post('/api/comic-info/bulk-write')
      .send({ mode: 'pending', overwriteForeign: false, limit: 1 });
    await waitForTask();

    const rows = await db.content.findMany({
      where: { id: { in: [idA, idB] } },
      select: { id: true, comicInfoWrittenHash: true }
    });
    expect(rows.filter((r) => r.comicInfoWrittenHash !== null)).toHaveLength(1);
    // B は A の後に作成したため id が大きく、先に（1件目として）処理される
    expect(rows.find((r) => r.id === idB)?.comicInfoWrittenHash).not.toBeNull();
    expect(rows.find((r) => r.id === idA)?.comicInfoWrittenHash).toBeNull();
  });

  it('mode: all で書き込み済みは skip:up-to-date として数えられる', async () => {
    await createMangaContent({ title: 'A', relDir: 'a' });
    await placeCbz('a', 3);

    await request(app)
      .post('/api/comic-info/bulk-write')
      .send({ mode: 'pending', overwriteForeign: false });
    await waitForTask();

    const res = await request(app)
      .post('/api/comic-info/bulk-write')
      .send({ mode: 'all', overwriteForeign: false });
    expect(res.status).toBe(202);
    await waitForTask();

    const task = registry.get(COMIC_INFO_BULK_WRITE_TASK_ID);
    expect(task?.counters).toContainEqual({
      key: 'skip:up-to-date',
      label: '最新のまま',
      count: 1
    });
  });

  it('overwriteForeign を指定すると他ツール製の ComicInfo.xml も上書きする', async () => {
    const foreignXml =
      '<ComicInfo><PageCount>3</PageCount><Pages><Page Image="0"/><Page Image="1"/>' +
      '<Page Image="2"/></Pages><Notes>ComicRack で編集</Notes></ComicInfo>';
    const id = await createMangaContent({ title: 'A', relDir: 'a' });
    await placeCbz('a', 3, { xml: foreignXml });

    await request(app)
      .post('/api/comic-info/bulk-write')
      .send({ mode: 'all', overwriteForeign: false });
    await waitForTask();
    expect(registry.get(COMIC_INFO_BULK_WRITE_TASK_ID)?.counters).toContainEqual({
      key: 'skip:foreign',
      label: '他ツール製（スキップ）',
      count: 1
    });

    await request(app)
      .post('/api/comic-info/bulk-write')
      .send({ mode: 'all', overwriteForeign: true });
    await waitForTask();

    const after = await db.content.findUnique({
      where: { id },
      select: { comicInfoWrittenHash: true }
    });
    expect(after?.comicInfoWrittenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  // 「先に大量の作品を積んで2回投げる」は実処理の速さ次第で先に終わってしまうため、
  // 終わらないタスクを同じ種類キーで立てて振る舞いを見る（backfill.test.ts と同じ流儀）
  it('走行中に 2 本目を開始しようとすると 409', async () => {
    await createMangaContent({ title: 'A', relDir: 'a' });
    await placeCbz('a', 3);
    registry.start(
      { id: COMIC_INFO_BULK_WRITE_TASK_ID, label: 'ComicInfo の一括書き込み' },
      () => new Promise<string>(() => {})
    );

    const res = await request(app)
      .post('/api/comic-info/bulk-write')
      .send({ mode: 'pending', overwriteForeign: false });
    expect(res.status).toBe(409);
  });

  it('body 不正（mode 無し / 余分なキー / limit 0）は 400', async () => {
    expect(
      (await request(app).post('/api/comic-info/bulk-write').send({ overwriteForeign: false }))
        .status
    ).toBe(400);
    expect(
      (
        await request(app)
          .post('/api/comic-info/bulk-write')
          .send({ mode: 'pending', overwriteForeign: false, extra: true })
      ).status
    ).toBe(400);
    expect(
      (
        await request(app)
          .post('/api/comic-info/bulk-write')
          .send({ mode: 'pending', overwriteForeign: false, limit: 0 })
      ).status
    ).toBe(400);
  });

  it('非 admin は 403', async () => {
    const res = await request(makeApp('user'))
      .post('/api/comic-info/bulk-write')
      .send({ mode: 'pending', overwriteForeign: false });
    expect(res.status).toBe(403);
  });
});
