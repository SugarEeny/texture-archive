// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createTestDb } from '../../test/createTestApp';
import { errorHandler } from '../../middleware/errorHandler';
import { stubAuth } from '../../test/stubAuth';
import { BackgroundTaskRegistry } from '../../helpers/backgroundTasks/taskRegistry';
import {
  FOLDER_IMPORT_TASK_ID,
  FOLDER_IMPORT_TASK_LABELS
} from '../../helpers/folderImport/importDtoTypes';
import { createFolderImportRouter } from './index';

// 採録・作品・走査を無条件 deleteMany するため専用 numbered DB（test287）
const db = createTestDb('test287.db');
const registry = new BackgroundTaskRegistry();
const app = express();
app.use(express.json());
app.use(stubAuth());
app.use(
  '/api',
  createFolderImportRouter({
    db,
    dataDir: '/nonexistent-data',
    importDir: '/nonexistent',
    registry
  })
);
app.use(errorHandler);

let siteId: number;
let scanId: number;

beforeEach(async () => {
  await db.folderImportScan.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  await db.platform.deleteMany();
  for (const id of ['image', 'manga', 'article']) {
    await db.contentType.upsert({ where: { id }, create: { id, name: id }, update: {} });
  }
  siteId = (await db.platform.create({ data: { name: 'サイト', type: 'purchase' } })).id;
  scanId = (await createScan('絵')).id;
});
afterAll(async () => {
  await db.$disconnect();
});

const createScan = (rootPath: string, route = 'purchase') =>
  db.folderImportScan.create({
    data: {
      rootPath,
      contentTypeId: 'image',
      route,
      platformId: siteId,
      unit: 'id',
      status: 'ready'
    }
  });
const item = (unitKey: string, matchKind: string, over: object = {}) =>
  db.folderImportItem.create({
    data: {
      scanId,
      sourcePath: '絵',
      unitKey,
      searchText: `絵\n${unitKey}`,
      fileCount: 1,
      totalBytes: 1n,
      manifestHash: '',
      parsed: '{}',
      matchKind,
      ...over
    }
  });
const collect = (externalId: string, title: string) =>
  db.collectedMetadata.create({
    data: {
      platformId: siteId,
      externalId,
      title,
      url: 'https://example.com/',
      payload: '{}',
      moduleVersion: 1,
      collectedAt: new Date()
    }
  });
const post = (path: string, body: object) =>
  request(app).post(`/api/folder-import/${path}`).send(body);
const decisions = async () =>
  Object.fromEntries(
    (await db.folderImportItem.findMany()).map((i) => [i.unitKey, `${i.decision}/${i.state}`])
  );

describe('POST /folder-import/items/select-all', () => {
  it('ID か題名が一致したものだけを、まとめて対象にする', async () => {
    await item('題名', 'title', { targetContentId: 1 });
    await item('要確認', 'title', { targetContentId: 2, reviewReason: '確認' });
    await item('済み', 'title', { targetContentId: 3, state: 'done' });
    await item('ID', 'id', { targetContentId: 4 });
    const res = await post('items/select-all', { kind: 'title', selected: true });
    expect(res.body).toEqual({ changed: 1 });
    expect(await decisions()).toEqual({
      題名: 'target/idle',
      要確認: 'none/idle',
      済み: 'none/done',
      ID: 'none/idle'
    });
    await post('items/select-all', { kind: 'title', selected: false });
    expect((await decisions())['題名']).toBe('none/idle');
  });

  it.each(['waiting', 'none', 'similar', 'registered', 'blocked', 'all'])(
    '%s はまとめて選べない',
    async (kind) => {
      expect((await post('items/select-all', { kind, selected: true })).status).toBe(400);
    }
  );
});

describe('POST /folder-import/items/decide', () => {
  it('対象から外す・飛ばす。取り込み中と取り込み済みは変えない', async () => {
    const a = await item('a', 'id', { targetContentId: 1, decision: 'target' });
    const b = await item('b', 'id', { decision: 'target', state: 'done' });
    const res = await post('items/decide', { ids: [a.id, b.id], decision: 'skip' });
    expect(res.body).toEqual({ changed: 1 });
    expect(await decisions()).toEqual({ a: 'skip/idle', b: 'target/done' });
    expect((await db.folderImportItem.findUnique({ where: { id: a.id } }))?.decidedByUser).toBe(
      true
    );
  });

  it('対象にできるのは、相手のあるものだけ', async () => {
    const a = await item('a', 'title', { targetContentId: 1 });
    const b = await item('b', 'none');
    const c = await item('c', 'blocked', { targetContentId: 1 });
    const res = await post('items/decide', { ids: [a.id, b.id, c.id], decision: 'target' });
    expect(res.body).toEqual({ changed: 1 });
    expect(await decisions()).toEqual({ a: 'target/idle', b: 'none/idle', c: 'none/idle' });
  });
});

describe('POST /folder-import/items/:id/target', () => {
  it('人が選んだ相手に決める。採録に対応する作品があれば、その作品へ付ける', async () => {
    const a = await item('a', 'similar');
    const collected = await collect('100', '星屑の図書館');
    const work = await db.content.create({
      data: {
        title: '星屑の図書館',
        contentTypeId: 'image',
        platformId: siteId,
        externalId: '100'
      }
    });
    const res = await post(`items/${a.id}/target`, { contentId: null, collectedId: collected.id });
    expect(res.body.item).toMatchObject({
      decision: 'target',
      decidedByUser: true,
      target: { contentId: work.id, collectedId: collected.id }
    });
  });

  it.each([
    ['ファイルのある作品', { path: 'contents/1' }, 409],
    ['ゴミ箱の作品', { deletedAt: new Date() }, 409],
    ['作品形式の違う作品', { contentTypeId: 'manga' }, 409]
  ])('%s は選べない', async (_label, over, status) => {
    const a = await item('a', 'similar');
    const work = await db.content.create({
      data: { title: 't', contentTypeId: 'image', ...over }
    });
    const res = await post(`items/${a.id}/target`, { contentId: work.id, collectedId: null });
    expect(res.status).toBe(status);
    expect(await decisions()).toEqual({ a: 'none/idle' });
  });

  it('取り込めない件・取り込み済みの件は 409、無い相手は 404', async () => {
    const collected = await collect('100', '星屑の図書館');
    const ref = { contentId: null, collectedId: collected.id };
    const blocked = await item('a', 'blocked');
    const done = await item('b', 'id', { state: 'done' });
    const ok = await item('c', 'similar');
    expect((await post(`items/${blocked.id}/target`, ref)).status).toBe(409);
    expect((await post(`items/${done.id}/target`, ref)).status).toBe(409);
    expect((await post(`items/${ok.id}/target`, { ...ref, collectedId: 999999 })).status).toBe(404);
  });
});

describe('POST /folder-import/items/register-new', () => {
  const unknown = { kind: 'unknown' };

  it('選んだものを、題名と持ち主を付けて新規登録へ回す', async () => {
    const a = await item('a', 'waiting');
    const b = await item('b', 'none');
    const res = await post('items/register-new', {
      selection: { ids: [a.id, b.id] },
      expected: { waiting: 1, none: 1 },
      owner: { kind: 'publisher', id: null, name: '月灯り工房' },
      titles: [{ id: b.id, title: ' 夜空 ' }]
    });
    expect(res.body).toEqual({ changed: 2 });
    const saved = await db.folderImportItem.findUniqueOrThrow({ where: { id: b.id } });
    expect(saved).toMatchObject({ decision: 'new', decidedByUser: true, newTitle: '夜空' });
    expect(JSON.parse(saved.newOwner!)).toEqual({
      kind: 'publisher',
      id: null,
      name: '月灯り工房'
    });
  });

  it('区分のすべてを回せる（画面に読み込んでいない分も）', async () => {
    await item('a', 'waiting');
    await item('b', 'waiting');
    await item('c', 'none');
    const res = await post('items/register-new', {
      selection: { kind: 'waiting' },
      expected: { waiting: 2 },
      owner: unknown
    });
    expect(res.body).toEqual({ changed: 2 });
    expect(await decisions()).toEqual({ a: 'new/idle', b: 'new/idle', c: 'none/idle' });
  });

  // 画面を開いている間に照合が変わり、見ていない件まで登録してしまうのを防ぐ
  it('画面に出ていた件数と違えば 409 で、何も変えない', async () => {
    await item('a', 'waiting');
    await item('b', 'waiting');
    const res = await post('items/register-new', {
      selection: { kind: 'waiting' },
      expected: { waiting: 1 },
      owner: unknown
    });
    expect(res.status).toBe(409);
    expect(await decisions()).toEqual({ a: 'none/idle', b: 'none/idle' });
  });

  it.each(['id', 'registered', 'blocked'])('%s の件は新規登録にできない', async (kind) => {
    const a = await item('a', kind);
    const res = await post('items/register-new', {
      selection: { ids: [a.id] },
      expected: { [kind]: 1 },
      owner: unknown
    });
    expect(res.status).toBe(400);
    expect(await decisions()).toEqual({ a: 'none/idle' });
  });

  it('定額支援・SNS の件が混ざるときは、サークルを持ち主にできない（作者と不明はできる）', async () => {
    const other = await createScan('支援', 'subscription');
    const a = await item('a', 'none');
    const b = await item('b', 'none', { scanId: other.id });
    const body = { selection: { ids: [a.id, b.id] }, expected: { none: 2 } };
    const publisher = { kind: 'publisher', id: null, name: '月灯り工房' };
    expect((await post('items/register-new', { ...body, owner: publisher })).status).toBe(400);
    const author = { kind: 'author', id: null, name: '青野' };
    expect((await post('items/register-new', { ...body, owner: author })).status).toBe(200);
    expect((await post('items/register-new', { ...body, owner: unknown })).status).toBe(200);
  });
});

describe('GET /folder-import/items/:id/targets', () => {
  it('ファイルを付けられる採録と作品を、題名（かな）か ID で探す', async () => {
    const a = await item('a', 'similar');
    await collect('100', 'ホシクズの図書館');
    await db.content.create({ data: { title: 'ほしくず', contentTypeId: 'image' } });
    await db.content.create({
      data: { title: 'ほしくず 済み', contentTypeId: 'image', path: 'contents/1' }
    });
    const find = async (q: string) =>
      (await request(app).get(`/api/folder-import/items/${a.id}/targets`).query({ q })).body.targets
        .map((t: { title: string }) => t.title)
        .sort();
    expect(await find('ほしくず')).toEqual(['ほしくず', 'ホシクズの図書館']);
    expect(await find('100')).toEqual(['ホシクズの図書館']);
    expect(await find(' ')).toEqual([]);
  });
});

// 相手を変えると、作りかけの作品が残ってしまう。続きは再試行で行う
describe('作品を作った後で失敗した件', () => {
  it('決定を変えられない（作品を作る前の失敗なら変えられる）', async () => {
    const work = await db.content.create({ data: { title: 't', contentTypeId: 'image' } });
    const made = await item('a', 'id', { state: 'failed', contentId: work.id });
    const before = await item('b', 'id', { state: 'failed' });
    const res = await post('items/decide', { ids: [made.id, before.id], decision: 'skip' });
    expect(res.body).toEqual({ changed: 1 });
    expect(await decisions()).toEqual({ a: 'none/failed', b: 'skip/failed' });
  });
});

describe('区分まるごとの新規登録', () => {
  // 個別に決めた持ち主・相手・「飛ばす」を、まとめての操作で上書きしない
  it('まだ決めていない件だけを変え、一覧の件数もそれと同じ数え方で返す', async () => {
    const work = await db.content.create({ data: { title: 't', contentTypeId: 'image' } });
    await item('a', 'waiting');
    await item('b', 'waiting', { state: 'failed', contentId: work.id });
    await item('c', 'waiting', { decision: 'skip' });
    await item('d', 'waiting', { decision: 'new', newOwner: '{"kind":"unknown"}' });
    await item('e', 'waiting', { decision: 'target' });
    const list = await request(app).get('/api/folder-import/items').query({ kind: 'waiting' });
    expect(list.body.undecided).toEqual({ waiting: 1, none: 0 });
    const res = await post('items/register-new', {
      selection: { kind: 'waiting' },
      expected: { waiting: 1 },
      owner: { kind: 'unknown' }
    });
    expect(res.body).toEqual({ changed: 1 });
    expect(await decisions()).toEqual({
      a: 'new/idle',
      b: 'none/failed',
      c: 'skip/idle',
      d: 'new/idle',
      e: 'target/idle'
    });
  });
});

describe('スキャンや照合をしている間', () => {
  it('保存で上書きされるので、選択の変更は 409 で断る。取り込みの間は変えられる', async () => {
    const { id } = await item('1', 'id', { targetCollectedId: (await collect('1', 'あ')).id });
    const during = async (label: string) => {
      let finish = () => {};
      registry.start({ id: FOLDER_IMPORT_TASK_ID, label }, () => {
        return new Promise<string>((resolve) => (finish = () => resolve('')));
      });
      const responses = [
        await post('items/select-all', { kind: 'id', selected: true }),
        await post('items/decide', { ids: [id], decision: 'skip' }),
        await post('items/register-new', {
          selection: { ids: [id] },
          expected: { waiting: 1 },
          owner: { kind: 'unknown' }
        }),
        await post(`items/${id}/target`, { contentId: null, collectedId: 1 })
      ];
      finish();
      await vi.waitFor(() =>
        expect(registry.get(FOLDER_IMPORT_TASK_ID)?.status).not.toBe('running')
      );
      return responses;
    };
    for (const label of [FOLDER_IMPORT_TASK_LABELS.scan, FOLDER_IMPORT_TASK_LABELS.rematch]) {
      for (const { status, body } of await during(label)) {
        expect(status).toBe(409);
        expect(body.error).toMatch(/元ファイルの削除が終わってから/);
      }
    }
    expect(await decisions()).toEqual({ '1': 'none/idle' });
    const [selectAll] = await during(FOLDER_IMPORT_TASK_LABELS.import);
    expect(selectAll.status).toBe(200);
  });
});
