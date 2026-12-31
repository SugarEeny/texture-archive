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
import type { TaskContext } from '../../helpers/backgroundTasks/taskTypes';
import { runSourceDelete } from '../../helpers/folderImport/runSourceDelete';
import { createFolderImportRouter } from './index';

// 作品・走査を無条件 deleteMany するため専用 numbered DB（test299）
const db = createTestDb('test299.db');
let base: string;
let importDir: string;
let dataDir: string;
let registry: BackgroundTaskRegistry;
let app: express.Application;

beforeEach(async () => {
  base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ta-source-cleanup-')));
  importDir = path.join(base, 'import');
  dataDir = path.join(base, 'data');
  fs.mkdirSync(importDir);
  fs.mkdirSync(dataDir);
  await db.folderImportScan.deleteMany();
  await db.folderImportRun.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.content.deleteMany();
  await ensureTestUser(db);
  await db.contentType.upsert({
    where: { id: 'files' },
    create: { id: 'files', name: 'その他ファイル' },
    update: {}
  });
  registry = new BackgroundTaskRegistry();
  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createFolderImportRouter({ db, dataDir, importDir, registry }));
  app.use(errorHandler);
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(base, { recursive: true, force: true });
});
afterAll(async () => {
  await db.$disconnect();
});

const get = (url: string) => request(app).get(`/api/folder-import/${url}`);
const post = (url: string, body: object) =>
  request(app).post(`/api/folder-import/${url}`).send(body);
const sources = () =>
  (fs.readdirSync(importDir, { recursive: true, encoding: 'utf8' }) as string[]).sort();
async function start(url: string, body: object) {
  const res = await post(url, body);
  expect(res.status).toBe(202);
  await vi.waitFor(() => expect(registry.get('folder-import')?.status).not.toBe('running'), {
    timeout: 10_000
  });
  return registry.get('folder-import')!;
}
/** フォルダに zip を置いてスキャンし、`imported` に挙げたものだけを新規の作品として取り込む */
async function prepare(rootPath: string, names: string[], imported = names) {
  fs.mkdirSync(path.join(importDir, rootPath), { recursive: true });
  for (const name of names) fs.writeFileSync(path.join(importDir, rootPath, name), name);
  await start('scans', {
    rootPath,
    contentTypeId: 'files',
    route: 'purchase',
    platformId: null,
    unit: 'file',
    fallbackRatingId: null
  });
  const scan = await db.folderImportScan.findUniqueOrThrow({ where: { rootPath } });
  if (imported.length === 0) return scan.id;
  await db.folderImportItem.updateMany({
    where: { scanId: scan.id, sourcePath: { in: imported.map((name) => `${rootPath}/${name}`) } },
    data: { decision: 'new', decidedByUser: true }
  });
  await start('runs', { expectedCount: imported.length });
  // 控えのファイル名は秒までなので、続けて取り込めるように消しておく
  fs.rmSync(path.join(dataDir, 'backups'), { recursive: true, force: true });
  return scan.id;
}
const savedFileOf = async (sourcePath: string) => {
  const item = await db.folderImportItem.findFirstOrThrow({ where: { sourcePath } });
  return path.join(dataDir, 'contents', String(item.contentId), path.basename(sourcePath));
};

describe('GET /folder-import/source-cleanup', () => {
  it('フォルダごとに、消せる件・未取り込みの件を数える', async () => {
    const a = await prepare('購入', ['1.zip', '22.zip', '3.zip'], ['1.zip', '22.zip']);
    const b = await prepare('まとめ', ['x.zip'], []);
    const { body } = await get('source-cleanup');
    expect(body).toMatchObject({ available: true, writeProblem: null });
    expect(body.scans).toHaveLength(2);
    expect(body.scans).toEqual(
      expect.arrayContaining([
        {
          scanId: a,
          rootPath: '購入',
          count: 2,
          bytes: 11,
          keptCount: 0,
          deletedCount: 0,
          notImportedCount: 1
        },
        expect.objectContaining({ scanId: b, count: 0, bytes: 0, notImportedCount: 1 })
      ])
    );
  });
});

describe('POST /folder-import/source-cleanup', () => {
  it('選んだフォルダの、取り込み済みのものだけを消す', async () => {
    const a = await prepare('購入', ['1.zip', '2.zip'], ['1.zip']);
    await prepare('まとめ', ['x.zip']);
    const task = await start('source-cleanup', { scanIds: [a], expectedCount: 1 });
    expect(task).toMatchObject({
      status: 'succeeded',
      done: 1,
      total: 1,
      summary: '1 件の元ファイルを消しました（5 B）',
      counters: [{ key: 'deleted', label: '消去済み（5 B）', count: 1 }]
    });
    expect(sources()).toEqual(['まとめ', 'まとめ/x.zip', '購入', '購入/2.zip'].sort());
    const { body } = await get('source-cleanup');
    expect(body.scans.find((scan: { scanId: number }) => scan.scanId === a)).toMatchObject({
      count: 0,
      deletedCount: 1,
      notImportedCount: 1
    });
  });

  it('消さなかった件は理由と一緒に残り、直した後にもう一度行うと消える', async () => {
    const scanId = await prepare('購入', ['1.zip', '2.zip']);
    const saved = await savedFileOf('購入/2.zip');
    fs.writeFileSync(saved, '2.ziP');
    await start('source-cleanup', { scanIds: [scanId], expectedCount: 2 });
    expect(sources()).toEqual(['購入', '購入/2.zip']);
    const kept = await get('source-cleanup/kept');
    expect(kept.body.rows).toEqual([
      expect.objectContaining({
        scanId,
        sourcePath: '購入/2.zip',
        reason: '中身が保存先と違います',
        contentId: expect.any(Number),
        title: expect.any(String)
      })
    ]);
    const { body } = await get('source-cleanup');
    expect(body.scans[0]).toMatchObject({ count: 1, keptCount: 1, deletedCount: 1 });

    fs.writeFileSync(saved, '2.zip');
    await start('source-cleanup', { scanIds: [scanId], expectedCount: 1 });
    expect(sources()).toEqual(['購入']);
    expect((await get('source-cleanup/kept')).body.rows).toEqual([]);
  });

  it('比べ方の指定が無ければ中身を全部比べる。大きさだけを選ぶと、中身の違いは見ない', async () => {
    const scanId = await prepare('購入', ['1.zip']);
    fs.writeFileSync(await savedFileOf('購入/1.zip'), '1.ziP');
    const body = { scanIds: [scanId], expectedCount: 1 };
    await start('source-cleanup', body);
    expect(sources()).toContain('購入/1.zip');
    expect((await post('source-cleanup', { ...body, compare: 'none' })).status).toBe(400);
    await start('source-cleanup', { ...body, compare: 'size' });
    expect(sources()).toEqual(['購入']);
  });

  it('画面を開いた後に件数が変わっていれば始めない', async () => {
    const scanId = await prepare('購入', ['1.zip']);
    const res = await post('source-cleanup', { scanIds: [scanId], expectedCount: 2 });
    expect(res.status).toBe(409);
    expect(sources()).toContain('購入/1.zip');
  });

  it('読み取り専用でつながっていれば始めない', async () => {
    const scanId = await prepare('購入', ['1.zip']);
    vi.spyOn(fs.promises, 'access').mockRejectedValue(
      Object.assign(new Error('EROFS: read-only file system'), { code: 'EROFS' })
    );
    expect((await get('source-cleanup')).body.writeProblem).toBe('read-only');
    const res = await post('source-cleanup', { scanIds: [scanId], expectedCount: 1 });
    expect(res.status).toBe(409);
    expect(res.body.error).toContain('読み取り専用');
    expect(sources()).toContain('購入/1.zip');
  });

  it('消す権限が無い失敗が続いたら、全体を止める', async () => {
    const names = Array.from({ length: 7 }, (_, i) => `${i}.zip`);
    const scanId = await prepare('購入', names);
    fs.chmodSync(path.join(importDir, '購入'), 0o555);
    const task = await start('source-cleanup', { scanIds: [scanId], expectedCount: 7 });
    fs.chmodSync(path.join(importDir, '購入'), 0o755);
    expect(task).toMatchObject({ status: 'failed', failureCount: 5 });
    expect(task.summary).toContain('元ファイルを消す権限がありません');
    expect(sources()).toHaveLength(8);
  });
});

describe('runSourceDelete', () => {
  it('中止したら次の件へ進まない。続きは、まだ確かめていない件から行う', async () => {
    const scanId = await prepare('購入', ['1.zip', '2.zip', '3.zip']);
    fs.writeFileSync(await savedFileOf('購入/1.zip'), '1.ziP');
    const order: string[] = [];
    const contextUntil = (count: number): TaskContext => ({
      setSteps: () => {},
      setDetail: () => {},
      advance: () => {},
      recordFailure: () => {},
      countUp: () => {},
      recordRecent: (title) => order.push(title),
      isCanceled: () => order.length >= count
    });
    const deps = { db, dataDir, importDir, rootRealPath: importDir };
    await runSourceDelete(contextUntil(2), deps, { scanIds: [scanId], compare: 'full' });
    expect(sources()).toEqual(['購入', '購入/1.zip', '購入/3.zip']);
    await runSourceDelete(contextUntil(3), deps, { scanIds: [scanId], compare: 'full' });
    expect(sources()).toEqual(['購入', '購入/1.zip']);
  });
});
