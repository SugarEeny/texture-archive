// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import * as fs from 'fs';
import * as os from 'os';
import path from 'path';
import { createTestDb } from '../../test/createTestApp';
import { errorHandler } from '../../middleware/errorHandler';
import { ensureTestUser, stubAuth } from '../../test/stubAuth';
import { BackgroundTaskRegistry } from '../../helpers/backgroundTasks/taskRegistry';
import { closeInterruptedFolderImports } from '../../helpers/folderImport/runImportScan';
import { createFolderImportRouter } from './index';

// 作品・採録・走査を無条件 deleteMany するため専用 numbered DB（test291）
const db = createTestDb('test291.db');
let base: string;
let importDir: string;
let dataDir: string;
let registry: BackgroundTaskRegistry;
let app: express.Application;
let siteId: number;

beforeEach(async () => {
  base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ta-import-run-')));
  importDir = path.join(base, 'import');
  dataDir = path.join(base, 'data');
  fs.mkdirSync(importDir);
  fs.mkdirSync(dataDir);
  await db.folderImportScan.deleteMany();
  await db.folderImportRun.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.content.deleteMany();
  await db.publisher.deleteMany();
  await db.platform.deleteMany();
  await ensureTestUser(db);
  await db.contentType.upsert({
    where: { id: 'files' },
    create: { id: 'files', name: 'その他ファイル' },
    update: {}
  });
  siteId = (await db.platform.create({ data: { name: 'サイト', type: 'purchase' } })).id;
  registry = new BackgroundTaskRegistry();
  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createFolderImportRouter({ db, dataDir, importDir, registry }));
  app.use(errorHandler);
});
afterEach(() => {
  vi.useRealTimers();
  fs.rmSync(base, { recursive: true, force: true });
});
afterAll(async () => {
  await db.$disconnect();
});

const collect = (externalId: string, publisher = '月灯り工房') =>
  db.collectedMetadata.create({
    data: {
      platformId: siteId,
      externalId,
      title: `作品${externalId}`,
      url: `https://example.com/works/${externalId}`,
      payload: JSON.stringify({ title: `作品${externalId}`, publisher }),
      moduleVersion: 1,
      collectedAt: new Date()
    }
  });
const post = (url: string, body: object = {}) =>
  request(app).post(`/api/folder-import/${url}`).send(body);
const get = (url: string) => request(app).get(`/api/folder-import/${url}`);
const waitForTask = () =>
  vi.waitFor(() => expect(registry.get('folder-import')?.status).not.toBe('running'), {
    timeout: 10_000
  });
async function start(url: string, body: object = {}) {
  const res = await post(url, body);
  expect(res.status).toBe(202);
  await waitForTask();
}
/** 控えのファイル名は秒までなので、続けて始めるときは時計を進める */
const passSeconds = () => vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 2000 });
/** ID の付いた zip を置いて採録を作り、走査まで済ませる */
async function scanned(ids: string[]) {
  for (const id of ids) {
    fs.writeFileSync(path.join(importDir, `${id}.zip`), id);
    await collect(id);
  }
  await start('scans', {
    rootPath: '',
    contentTypeId: 'files',
    route: 'purchase',
    platformId: siteId,
    unit: 'file',
    fallbackRatingId: null
  });
}
const states = async () =>
  (await db.folderImportItem.findMany({ orderBy: { sourcePath: 'asc' } })).map((i) => i.state);

describe('GET /folder-import/preview', () => {
  it('取り込む件数と容量を、決まり方ごとに出す。新しく作るサークルの数も出す', async () => {
    await db.publisher.create({ data: { name: '月灯り工房' } });
    await scanned(['10000001', '10000002']);
    await collect('10000003', '初めてのサークル');
    fs.writeFileSync(path.join(importDir, '10000003.zip'), 'x');
    fs.writeFileSync(path.join(importDir, '20000000.zip'), 'x');
    await start('scans', {
      rootPath: '',
      contentTypeId: 'files',
      route: 'purchase',
      platformId: siteId,
      unit: 'file',
      fallbackRatingId: null
    });
    const waiting = await db.folderImportItem.findFirstOrThrow({ where: { matchKind: 'waiting' } });
    await post('items/register-new', {
      selection: { ids: [waiting.id] },
      expected: { waiting: 1 },
      owner: { kind: 'unknown' }
    });

    const { body } = await get('preview');
    expect(body.groups).toEqual([
      { decision: 'new', matchKind: 'waiting', count: 1, bytes: 1 },
      { decision: 'target', matchKind: 'id', count: 3, bytes: 17 }
    ]);
    expect(body).toMatchObject({
      total: 4,
      bytes: 18,
      rebuiltBytes: 0,
      newOwnerCount: 1,
      unknownOwnerCount: 1,
      sourceWritable: true
    });
    expect(body.freeBytes).toBeGreaterThan(0);
  });
});

describe('POST /folder-import/runs', () => {
  it('控えを取ってから取り込み、結果を残す', async () => {
    await scanned(['10000001', '10000002']);
    await start('runs', { expectedCount: 2 });
    expect(await states()).toEqual(['done', 'done']);
    expect(await db.content.count({ where: { path: { not: null } } })).toBe(2);
    const { body } = await get('runs/latest');
    expect(body.run).toMatchObject({
      status: 'finished',
      done: 2,
      failed: 0,
      remaining: 0,
      errorMessage: null
    });
    expect(body.run.backupName).toMatch(/\.db$/);
    expect(registry.get('folder-import')?.counters).toMatchObject([{ key: 'done', count: 2 }]);
  });

  it('画面で見ていた件数と違えば 409 で、何も始めない', async () => {
    await scanned(['10000001']);
    expect((await post('runs', { expectedCount: 2 })).status).toBe(409);
    expect((await post('runs', { expectedCount: 0 })).status).toBe(400);
    expect(await db.folderImportRun.count()).toBe(0);
    expect(await states()).toEqual(['idle']);
  });

  it('控えを取れなければ、取り込みを始めない', async () => {
    await scanned(['10000001']);
    // 控えの置き場所をファイルでふさぐ
    fs.rmSync(path.join(dataDir, 'backups'), { recursive: true, force: true });
    fs.writeFileSync(path.join(dataDir, 'backups'), 'x');
    await start('runs', { expectedCount: 1 });
    expect(registry.get('folder-import')?.status).toBe('failed');
    expect(await states()).toEqual(['idle']);
    expect(await db.folderImportRun.count()).toBe(0);
  });

  it('1 件の失敗では止まらない。失敗した分だけをやり直せる', async () => {
    await scanned(['10000001', '10000002', '10000003']);
    fs.writeFileSync(path.join(importDir, '10000002.zip'), 'スキャンの後に変わった');
    await start('runs', { expectedCount: 3 });
    expect(await states()).toEqual(['done', 'failed', 'done']);
    const failures = await get('runs/latest/failures');
    expect(failures.body.rows).toMatchObject([
      { sourcePath: '10000002.zip', message: expect.stringMatching(/変わりました/) }
    ]);

    fs.writeFileSync(path.join(importDir, '10000002.zip'), '10000002');
    // 走査し直すと、いまのファイルの構成で覚え直す（失敗の印は残る）
    await start('scans', {
      rootPath: '',
      contentTypeId: 'files',
      route: 'purchase',
      platformId: siteId,
      unit: 'file',
      fallbackRatingId: null
    });
    passSeconds();
    await start('runs/retry-failed');
    expect(await states()).toEqual(['done', 'done', 'done']);
    expect((await get('runs/latest')).body.run).toMatchObject({ done: 3, failed: 0 });
    expect(await db.folderImportRun.count()).toBe(1);
  });
});

describe('バリアントのある作品', () => {
  /** `作品/10000001.zip` を本体に、`別/…` をバリアントにして確定した状態 */
  async function confirmed() {
    for (const [dir, body] of [
      ['作品', '10000001'],
      ['別', 'x']
    ]) {
      fs.mkdirSync(path.join(importDir, dir));
      fs.writeFileSync(path.join(importDir, dir, '10000001.zip'), body);
    }
    await scanned([]);
    await collect('10000001');
    await start('rematch');
    await db.folderImportItem.updateMany({
      where: { leadId: null },
      data: { decision: 'target', decidedByUser: true }
    });
  }

  it('作品の数は本体だけで数え、容量とバリアントの数は別に出す', async () => {
    await confirmed();
    expect((await get('preview')).body).toMatchObject({ total: 1, variantCount: 1, bytes: 9 });
  });

  it('本体に続けて、バリアントも取り込む', async () => {
    await confirmed();
    await start('runs', { expectedCount: 1 });
    expect(await states()).toEqual(['done', 'done']);
    const parent = await db.content.findFirstOrThrow({ where: { parentContentId: null } });
    const children = await db.content.findMany({ where: { parentContentId: parent.id } });
    expect(children).toMatchObject([{ label: '別' }]);
    expect((await get('runs/latest')).body.run).toMatchObject({ done: 2, doneBytes: 9 });
    // 本体に入った続きのページは、件数には数えない（容量には入れる）
    await db.folderImportItem.updateMany({
      where: { leadId: { not: null } },
      data: { role: 'page' }
    });
    expect((await get('runs/latest')).body.run).toMatchObject({ done: 1, doneBytes: 9 });
  });

  it('本体が失敗したらバリアントも失敗にし、やり直すと両方を取り込む', async () => {
    await confirmed();
    const lead = await db.folderImportItem.findFirstOrThrow({ where: { leadId: null } });
    await db.folderImportItem.update({ where: { id: lead.id }, data: { manifestHash: 'x' } });
    await start('runs', { expectedCount: 1 });
    expect(await states()).toEqual(['failed', 'failed']);
    expect(await db.content.count()).toBe(0);
    await db.folderImportItem.update({
      where: { id: lead.id },
      data: { manifestHash: lead.manifestHash }
    });
    passSeconds();
    await start('runs/retry-failed');
    expect(await states()).toEqual(['done', 'done']);
  });

  it('失敗の後に「取り込まない」へ変えたファイルは、やり直しても取り込まない', async () => {
    await confirmed();
    const rows = await db.folderImportItem.findMany({ orderBy: { id: 'asc' } });
    const lead = rows.find((row) => row.leadId === null)!;
    const other = rows.find((row) => row.leadId !== null)!;
    await db.folderImportItem.update({ where: { id: lead.id }, data: { manifestHash: 'x' } });
    await start('runs', { expectedCount: 1 });
    await db.folderImportItem.update({
      where: { id: lead.id },
      data: { manifestHash: lead.manifestHash }
    });
    const members = [
      { id: lead.id, role: 'main' },
      { id: other.id, role: 'excluded' }
    ];
    expect((await post(`items/${lead.id}/arrangement`, { members })).status).toBe(200);
    expect(await states()).toEqual(['idle', 'idle']);
    // 前の版で失敗のまま残っていた件も、役割と決定を見て外す
    await db.folderImportItem.updateMany({
      data: { state: 'failed', runId: (await db.folderImportRun.findFirstOrThrow()).id }
    });
    passSeconds();
    await start('runs/retry-failed');
    expect(await db.content.count()).toBe(1);
  });

  it('対象から外した件は、失敗のやり直しに入れない', async () => {
    await scanned(['10000001', '10000002']);
    await db.folderImportItem.updateMany({ data: { manifestHash: 'x' } });
    await start('runs', { expectedCount: 2 });
    const [a] = await db.folderImportItem.findMany({ orderBy: { sourcePath: 'asc' } });
    await post('items/decide', { ids: [a.id], decision: 'none' });
    passSeconds();
    const before = a.finishedAt;
    await start('runs/retry-failed');
    const after = await db.folderImportItem.findUniqueOrThrow({ where: { id: a.id } });
    expect(after.finishedAt).toEqual(before);
  });

  it('残りをやめて取り残されたバリアントは、次の取り込みで一緒に入れる', async () => {
    await confirmed();
    await start('runs', { expectedCount: 1 });
    const variant = await db.folderImportItem.findFirstOrThrow({
      where: { leadId: { not: null } }
    });
    await db.content.delete({ where: { id: variant.contentId! } });
    await db.folderImportItem.update({ where: { id: variant.id }, data: { state: 'queued' } });
    await post('runs/discard');
    passSeconds();
    await scanned(['10000009']);
    expect((await get('preview')).body).toMatchObject({ total: 1, variantCount: 1 });
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 4000 });
    await start('runs', { expectedCount: 1 });
    expect(await db.content.count({ where: { parentContentId: { not: null } } })).toBe(1);
  });

  it('本体の後で止まっていたら、再開でバリアントだけを取り込む', async () => {
    await confirmed();
    await start('runs', { expectedCount: 1 });
    const variant = await db.folderImportItem.findFirstOrThrow({
      where: { leadId: { not: null } }
    });
    await db.content.delete({ where: { id: variant.contentId! } });
    await db.folderImportItem.update({ where: { id: variant.id }, data: { state: 'queued' } });
    await db.folderImportRun.updateMany({ data: { status: 'interrupted' } });
    passSeconds();
    await start('runs/resume');
    expect(await states()).toEqual(['done', 'done']);
    expect(await db.content.count({ where: { parentContentId: { not: null } } })).toBe(1);
  });
});

describe('途中で止まった取り込み', () => {
  /** 2 件目の前でサーバーが落ちた状態 */
  async function interrupted() {
    await scanned(['10000001', '10000002']);
    const run = await db.folderImportRun.create({ data: { status: 'running' } });
    await db.folderImportItem.updateMany({ data: { state: 'queued', runId: run.id } });
    await db.folderImportItem.updateMany({
      where: { sourcePath: '10000002.zip' },
      data: { state: 'running' }
    });
    await closeInterruptedFolderImports(db);
  }

  it('再開すると、残りだけを同じ回として取り込む', async () => {
    await interrupted();
    expect((await get('runs/latest')).body.run).toMatchObject({
      status: 'interrupted',
      remaining: 2
    });
    await start('runs/resume');
    expect(await states()).toEqual(['done', 'done']);
    expect((await get('runs/latest')).body.run).toMatchObject({ status: 'finished', done: 2 });
  });

  it('残りがある間は、新しい取り込みを始められない。やめれば始められる', async () => {
    await interrupted();
    expect((await post('runs', { expectedCount: 1 })).status).toBe(409);
    const res = await post('runs/discard');
    expect(res.body).toEqual({ released: 2 });
    expect(await states()).toEqual(['idle', 'idle']);
    await start('runs', { expectedCount: 2 });
    expect(await states()).toEqual(['done', 'done']);
  });

  it('続きが無ければ、再開も再試行も 409', async () => {
    expect((await post('runs/resume')).status).toBe(409);
    expect((await post('runs/retry-failed')).status).toBe(409);
  });

  // 数万件すべてが「ファイルが変わりました」で失敗するのを防ぐ
  it('途中で移行元が外れたら、残りを失敗にせずに止める', async () => {
    await interrupted();
    await db.folderImportItem.updateMany({ data: { manifestHash: 'x' } });
    const moved = path.join(base, 'moved');
    const res = await post('runs/resume');
    fs.renameSync(importDir, moved);
    expect(res.status).toBe(202);
    await waitForTask();
    expect((await get('runs/latest')).body.run).toMatchObject({ status: 'stopped', remaining: 2 });
    expect(registry.get('folder-import')?.status).toBe('failed');
  });

  it('中止すると、いまの 1 件を終えてから止まり、残りを再開できる', async () => {
    await interrupted();
    expect((await post('runs/resume')).status).toBe(202);
    registry.cancel('folder-import');
    await waitForTask();
    const { run } = (await get('runs/latest')).body;
    expect(run.status).toBe('canceled');
    expect(run.remaining).toBeGreaterThan(0);
    passSeconds();
    await start('runs/resume');
    expect(await states()).toEqual(['done', 'done']);
  });
});
