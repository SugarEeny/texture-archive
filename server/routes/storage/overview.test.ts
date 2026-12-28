// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { createDb } from '../../helpers/prismaClient';
import { createStorageOverviewRouter } from './overview';
import { errorHandler } from '../../middleware/errorHandler';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';
import { resetStorageUsageCacheForTest } from '../../helpers/storage/usage/cache';

const testDbPath = path.resolve(__dirname, '../../../prisma/test56.db');
const db = createDb(`file:${testDbPath}`);
let dataDir: string;

const clean = async () => {
  await db.content.deleteMany({ where: { title: { startsWith: '__overview_test__' } } });
};

function buildApp(auth: express.RequestHandler): express.Express {
  const app = express();
  app.use(express.json());
  app.use(auth);
  app.use('/api', createStorageOverviewRouter(db, dataDir));
  app.use(errorHandler);
  return app;
}

function mkFile(relPath: string, bytes: number): void {
  const abs = path.join(dataDir, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, Buffer.alloc(bytes));
}

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-overview-test-'));
  resetStorageUsageCacheForTest();
  await clean();
  await ensureTestUser(db);
  await db.contentType.upsert({
    where: { id: 'manga' },
    update: {},
    create: { id: 'manga', name: '漫画' }
  });
});

afterEach(async () => {
  fs.rmSync(dataDir, { recursive: true, force: true });
  await clean();
});

afterAll(async () => {
  await db.$disconnect();
});

describe('GET /api/storage/overview', () => {
  it('ディスク・用途別・種類別・作品別・ゴミ箱・孤児を返す', async () => {
    mkFile('.cache/page/1/0-light.webp', 40);

    const res = await request(buildApp(stubAuth())).get('/api/storage/overview');

    expect(res.status).toBe(200);
    expect(res.body.data.buckets).toEqual(expect.arrayContaining([{ id: 'cachePage', bytes: 40 }]));
    expect(Array.isArray(res.body.contentTypes)).toBe(true);
    expect(Array.isArray(res.body.contents.items)).toBe(true);
    expect(res.body.contents.restCount).toBe(0);
    expect(res.body.contents.restBytes).toBe(0);
    expect(res.body.trash).toEqual({ bytes: 0, count: 0 });
    expect(res.body.orphans.items).toEqual([]);
    expect(res.body.scannedAt).toBeTruthy();
  });

  it('作品の実ディスク使用量を作品別一覧に載せる', async () => {
    const content = await db.content.create({
      data: { title: '__overview_test__a', contentTypeId: 'manga', path: 'contents/other/701' }
    });
    mkFile('contents/other/701/book.cbz', 300);

    const res = await request(buildApp(stubAuth())).get('/api/storage/overview');

    expect(res.body.contents.items).toEqual([
      expect.objectContaining({ id: content.id, title: '__overview_test__a', bytes: 300 })
    ]);
  });

  it('視聴制限ユーザーには一覧を絞るが、種類別とゴミ箱の合計は全体値のまま返す', async () => {
    await db.content.create({
      data: { title: '__overview_test__b', contentTypeId: 'manga', path: 'contents/other/702' }
    });
    mkFile('contents/other/702/book.cbz', 300);

    const open = await request(buildApp(stubAuth())).get('/api/storage/overview');
    resetStorageUsageCacheForTest();
    // 許可 0 件 + 未分類も不可 ＝ 何も見えないユーザー
    const limited = await request(
      buildApp(stubAuth({ role: 'user', allowedMaturityIds: [], allowUnrated: false }))
    ).get('/api/storage/overview');

    expect(limited.status).toBe(200);
    expect(limited.body.contents.items).toEqual([]);
    // 溢れ件数も 0 にしないと「ほか N件」から作品の存在が漏れる
    expect(limited.body.contents.restCount).toBe(0);
    // 容量だけではタイトルが漏れないため、合計は絞らない
    expect(limited.body.contentTypes).toEqual(open.body.contentTypes);
    expect(limited.body.data.buckets).toEqual(open.body.data.buckets);
  });

  it('DB に無いディレクトリを孤児として返す', async () => {
    // 既知の作品を 1 件置くことで contents/other まで降りる。
    // DB が 1 件も知らない場合は contents 丸ごとが 1 エントリの孤児になるのが仕様
    await db.content.create({
      data: { title: '__overview_test__c', contentTypeId: 'manga', path: 'contents/other/703' }
    });
    mkFile('contents/other/703/book.cbz', 10);
    mkFile('contents/other/999999/lost.bin', 55);

    const res = await request(buildApp(stubAuth())).get('/api/storage/overview');

    expect(res.body.orphans.items).toEqual([{ path: 'contents/other/999999', bytes: 55 }]);
    expect(res.body.orphans.bytes).toBe(55);
  });

  it('force=1 で再走査する', async () => {
    mkFile('.cache/page/1/0-light.webp', 40);
    const app = buildApp(stubAuth());
    await request(app).get('/api/storage/overview');
    mkFile('.cache/page/1/1-light.webp', 1000);

    const res = await request(app).get('/api/storage/overview?force=1');

    expect(res.body.data.buckets).toEqual(
      expect.arrayContaining([{ id: 'cachePage', bytes: 1040 }])
    );
  });
});
