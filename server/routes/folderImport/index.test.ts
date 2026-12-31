// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import * as fs from 'fs';
import * as os from 'os';
import path from 'path';
import { createTestDb } from '../../test/createTestApp';
import { errorHandler } from '../../middleware/errorHandler';
import { stubAuth } from '../../test/stubAuth';
import { BackgroundTaskRegistry } from '../../helpers/backgroundTasks/taskRegistry';
import { createFolderImportRouter } from './index';

// 採録・作品・走査を無条件 deleteMany するため専用 numbered DB（test286）
const db = createTestDb('test286.db');
let base: string;
let importDir: string;
let registry: BackgroundTaskRegistry;
let app: express.Application;
let siteId: number;

function buildApp(role: 'admin' | 'viewer' = 'admin', dir = importDir) {
  const built = express();
  built.use(express.json());
  built.use(stubAuth({ role }));
  built.use(
    '/api',
    createFolderImportRouter({ db, dataDir: path.join(base, 'data'), importDir: dir, registry })
  );
  // このルータの後ろにある他の API を、管理者専用にしていないことを見る
  built.get('/api/other', (_req, res) => res.json({ ok: true }));
  built.use(errorHandler);
  return built;
}

beforeEach(async () => {
  base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ta-import-api-')));
  importDir = path.join(base, 'import');
  fs.mkdirSync(importDir);
  fs.mkdirSync(path.join(base, 'data'));
  await db.folderImportScan.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.content.deleteMany();
  await db.publisher.deleteMany();
  await db.platform.deleteMany();
  for (const id of ['image', 'article']) {
    await db.contentType.upsert({ where: { id }, create: { id, name: id }, update: {} });
  }
  siteId = (await db.platform.create({ data: { name: 'サイト', type: 'purchase' } })).id;
  registry = new BackgroundTaskRegistry();
  app = buildApp();
});
afterEach(() => fs.rmSync(base, { recursive: true, force: true }));
afterAll(async () => {
  await db.$disconnect();
});

function put(relPath: string, body = 'x') {
  const abs = path.join(importDir, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, body);
}
const collect = (externalId: string, title: string, payload: object = {}) =>
  db.collectedMetadata.create({
    data: {
      platformId: siteId,
      externalId,
      title,
      url: `https://example.com/works/${externalId}`,
      payload: JSON.stringify({ title, ...payload }),
      moduleVersion: 1,
      collectedAt: new Date()
    }
  });
const settings = (over: object = {}) => ({
  rootPath: '絵',
  contentTypeId: 'image',
  route: 'purchase',
  platformId: siteId,
  unit: 'id',
  fallbackRatingId: null,
  ...over
});
const waitForTask = () =>
  vi.waitFor(() => expect(registry.get('folder-import')?.status).not.toBe('running'));
async function scan(over: object = {}) {
  const res = await request(app).post('/api/folder-import/scans').send(settings(over));
  expect(res.status).toBe(202);
  await waitForTask();
}
const list = (query: object = {}) => request(app).get('/api/folder-import/items').query(query);

describe('権限', () => {
  it('一般ユーザーは GET も 403。ほかの API には影響しない', async () => {
    const viewer = buildApp('viewer');
    expect((await request(viewer).get('/api/folder-import/status')).status).toBe(403);
    expect((await request(viewer).get('/api/folder-import/items')).status).toBe(403);
    expect((await request(viewer).get('/api/other')).status).toBe(200);
  });
});

describe('GET /folder-import/status', () => {
  it('移行元が無ければ理由を返し、フォルダの一覧と走査は 409 にする', async () => {
    const detached = buildApp('admin', path.join(base, 'nothing'));
    const res = await request(detached).get('/api/folder-import/status');
    expect(res.body.root).toEqual({ available: false, reason: 'missing' });
    expect((await request(detached).get('/api/folder-import/folders')).status).toBe(409);
    const start = await request(detached).post('/api/folder-import/scans').send(settings());
    expect(start.status).toBe(409);
  });

  it('サーバーの中のパスは返さない', async () => {
    const res = await request(app).get('/api/folder-import/status');
    expect(res.body.root).toEqual({ available: true, writable: true });
  });
});

describe('GET /folder-import/folders', () => {
  it('直下のフォルダを返し、外へ出るパスは 400', async () => {
    put('絵/98765432.jpg');
    const res = await request(app).get('/api/folder-import/folders');
    expect(res.body.folders).toEqual([{ name: '絵', relPath: '絵' }]);
    const outside = await request(app).get('/api/folder-import/folders').query({ path: '../data' });
    expect(outside.status).toBe(400);
  });
});

describe('POST /folder-import/sample', () => {
  it('実際のファイル名を、走査と同じ規則で読んで見せる（何も保存しない）', async () => {
    put('絵/98765432_p0.jpg');
    put('絵/98765432_p1.jpg');
    put('絵/夜空.jpg');
    const res = await request(app).post('/api/folder-import/sample').send(settings());
    expect(res.status).toBe(200);
    expect(res.body.rows).toMatchObject([
      { name: '98765432_p0.jpg', externalId: '98765432', page: 0, unitFileCount: 2 },
      { name: '98765432_p1.jpg', externalId: '98765432', page: 1, unitFileCount: 2 },
      { name: '夜空.jpg', externalId: null, page: null, unitName: '夜空.jpg', unitFileCount: 1 }
    ]);
    expect(await db.folderImportScan.count()).toBe(0);
  });
});

describe('POST /folder-import/scans', () => {
  it('走査して、一覧・件数・相手の表示を返す', async () => {
    await collect('98765432', '星屑の図書館', { publisher: '月灯り工房' });
    put('絵/98765432.jpg', 'abc');
    put('絵/11112222.jpg');
    await scan();

    const status = await request(app).get('/api/folder-import/status');
    expect(status.body.scans).toMatchObject([
      { rootPath: '絵', status: 'ready', itemCount: 2, selectedCount: 1, doneCount: 0 }
    ]);
    const res = await list();
    expect(res.body).toMatchObject({ total: 2, selected: 1 });
    expect(res.body.byKind).toMatchObject({ all: 2, id: 1, waiting: 1, none: 0 });
    expect(res.body.items[1]).toMatchObject({
      name: '98765432',
      sourcePath: '絵',
      totalBytes: 3,
      decision: 'target',
      target: { title: '星屑の図書館', ownerName: '月灯り工房', externalId: '98765432' }
    });
  });

  it('同じフォルダは設定を変えて走査し直せる（件は 1 組のまま）', async () => {
    put('絵/98765432_p0.jpg');
    put('絵/98765432_p1.jpg');
    await scan();
    await scan({ unit: 'file' });
    const res = await list();
    expect(res.body.items.map((i: { name: string }) => i.name)).toEqual([
      '98765432_p0.jpg',
      '98765432_p1.jpg'
    ]);
    expect(await db.folderImportScan.count()).toBe(1);
  });

  // 同じファイルが 2 件になり、別々の作品として 2 回取り込まれるのを防ぐ
  it('入れ子のフォルダは、細かい方の走査だけが持つ（どちらの順で走査しても）', async () => {
    put('絵/98765432.jpg');
    put('絵/まとめ/11112222.jpg');
    const paths = async () =>
      (await list()).body.items.map((i: { sourcePath: string }) => i.sourcePath);
    await scan();
    await scan({ rootPath: '絵/まとめ' });
    expect(await paths()).toEqual(['絵', '絵/まとめ']);
    await scan();
    expect(await paths()).toEqual(['絵', '絵/まとめ']);
    const owner = await db.folderImportItem.findFirstOrThrow({
      where: { sourcePath: '絵/まとめ' },
      select: { scan: { select: { rootPath: true } } }
    });
    expect(owner.scan.rootPath).toBe('絵/まとめ');
  });

  it.each([
    ['作品形式が無い', { contentTypeId: 'nothing' }],
    ['記事はファイルを持たない', { contentTypeId: 'article' }],
    ['プラットフォームが無い', { platformId: 999999 }],
    ['レーティングが無い', { fallbackRatingId: 'nothing' }],
    ['単位が不正', { unit: 'other' }],
    ['外へ出るパス', { rootPath: '../data' }]
  ])('%s なら 400 で、スキャンを始めない', async (_label, over) => {
    put('絵/98765432.jpg');
    const res = await request(app).post('/api/folder-import/scans').send(settings(over));
    expect(res.status).toBe(400);
    expect(registry.get('folder-import')).toBeNull();
    expect(await db.folderImportScan.count()).toBe(0);
  });

  it('ほかの走査や取り込みの途中なら 409 で、設定も変えない', async () => {
    put('絵/98765432.jpg');
    await scan();
    let finish = () => {};
    registry.start({ id: 'folder-import', label: 't' }, async () => {
      await new Promise<void>((resolve) => (finish = resolve));
      return '';
    });
    const res = await request(app)
      .post('/api/folder-import/scans')
      .send(settings({ unit: 'file' }));
    finish();
    expect(res.status).toBe(409);
    expect((await db.folderImportScan.findFirstOrThrow()).unit).toBe('id');
  });

  it('取り込み待ちの件が残っているフォルダは、走査し直せない', async () => {
    put('絵/98765432.jpg');
    await scan();
    await db.folderImportItem.updateMany({ data: { state: 'queued' } });
    const res = await request(app).post('/api/folder-import/scans').send(settings());
    expect(res.status).toBe(409);
  });
});

describe('POST /folder-import/rematch', () => {
  it('後から届いた採録に当て直す', async () => {
    put('絵/98765432.jpg');
    await scan();
    expect((await list()).body.items[0].matchKind).toBe('waiting');
    await collect('98765432', '星屑の図書館');
    expect((await request(app).post('/api/folder-import/rematch')).status).toBe(202);
    await waitForTask();
    expect((await list()).body.items[0].matchKind).toBe('id');
  });
});

// 「採録がまだありません」だけだと、設定の間違いなのか本当に無いのかが分からない
describe('採録待ちの理由', () => {
  const hintOf = async () => (await list()).body.items[0].waitingHint;
  beforeEach(() => put('絵/98765432_p0.jpg'));

  it('別のプラットフォームに同じ ID の採録があれば、その名前と直し方を返す', async () => {
    await collect('98765432', '星屑の図書館');
    const other = await db.platform.create({ data: { name: '別のサイト', type: 'purchase' } });
    for (const platformId of [null, other.id]) {
      await scan({ platformId });
      const hint = await hintOf();
      expect(hint.message).toBe('「サイト」に同じ ID の採録があります');
      expect(hint.action).toMatch(/プラットフォーム/);
    }
  });

  it('走査の後に採録が届いていれば、照合のやり直しを勧める', async () => {
    await scan();
    await collect('98765432', '星屑の図書館');
    const hint = await hintOf();
    expect(hint.message).toMatch(/採録が届いています/);
    expect(hint.action).toMatch(/照合だけ/);
  });

  it('どこにも採録が無ければ、未選択のときだけ理由を返す', async () => {
    await scan({ platformId: null });
    expect((await hintOf()).message).toMatch(/プラットフォームが未選択/);
    await scan();
    expect(await hintOf()).toBeNull();
  });

  it('採録待ちでない件には付けない', async () => {
    await collect('98765432', '星屑の図書館');
    await scan();
    expect(await hintOf()).toBeNull();
  });
});

describe('GET /folder-import/items', () => {
  beforeEach(async () => {
    for (const name of ['11111111', '22222222', '33333333', 'ホシクズ']) put(`絵/${name}.jpg`);
    await scan();
  });

  it('区分で絞る。取り込み済みは「取り込み済み」だけに出る', async () => {
    const [first] = (await list()).body.items;
    await db.folderImportItem.update({ where: { id: first.id }, data: { state: 'done' } });
    const waiting = await list({ kind: 'waiting' });
    expect(waiting.body.total).toBe(2);
    expect(waiting.body.byKind).toMatchObject({ all: 4, waiting: 2, registered: 1, none: 1 });
    const registered = await list({ kind: 'registered' });
    expect(registered.body.items.map((i: { id: number }) => i.id)).toEqual([first.id]);
    expect((await list({ kind: 'other' })).status).toBe(400);
  });

  it('検索はかなとパスに当たり、件数も検索に合わせる', async () => {
    const res = await list({ q: 'ほしくず' });
    expect(res.body.total).toBe(1);
    expect(res.body.byKind).toMatchObject({ all: 1, waiting: 0 });
    expect((await list({ q: '絵' })).body.total).toBe(4);
  });

  it('ページに分ける', async () => {
    const res = await list({ page: 2, pageSize: 3 });
    expect(res.body).toMatchObject({ total: 4, page: 2, pageSize: 3 });
    expect(res.body.items).toHaveLength(1);
  });
});

describe('GET /folder-import/items の並び順', () => {
  // 同じ作品のファイルが、フォルダ順では離れて並ぶ形にしておく
  beforeEach(async () => {
    await collect('98765432', '夜空');
    await collect('55556666', '海辺のねこ');
    await collect('77778888', '星屑の図書館と司書たち');
    for (const name of [
      '98765432_p0',
      '55556666_p0',
      '11112222_p0',
      '星屑の図書館と司書',
      'メモ'
    ]) {
      put(`絵/A/${name}.jpg`);
      put(`絵/B/${name}.jpg`);
    }
    await scan();
  });
  const labels = async (query: object) =>
    (await list(query)).body.items.map(
      (i: { sourcePath: string; name: string }) => `${i.sourcePath.slice(-1)}:${i.name.slice(0, 4)}`
    );
  const byTarget = [
    // ID が一致したものは、フォルダが違っても 1 作品 = 1 行にまとまっている
    ...['A:9876', 'A:5555'],
    // 相手の無いものは後ろ。採録待ちは同じ ID、似ているは同じ候補で隣り合う
    ...['A:1111', 'B:1111', 'A:星屑の図', 'B:星屑の図', 'A:メモ.j', 'B:メモ.j']
  ];

  it('一致した作品ごとに並べると、同じ ID・同じ候補のものがフォルダが違っても隣に来る', async () => {
    expect(await labels({ sort: 'target' })).toEqual(byTarget);
  });

  it('ページをまたいでも、順番が途切れず重ならない', async () => {
    const pages = [];
    for (const page of [1, 2, 3]) {
      pages.push(...(await labels({ sort: 'target', page, pageSize: 3 })));
    }
    expect(pages).toEqual(byTarget);
  });

  it('指定が無ければフォルダ順。知らない並びは 400', async () => {
    const folders = (await labels({})).map((label: string) => label[0]);
    expect(folders).toEqual([...folders].sort());
    expect(await labels({ sort: 'path' })).toEqual(await labels({}));
    expect((await list({ sort: 'other' })).status).toBe(400);
  });
});
