// @vitest-environment node
/**
 * パブリッシャーのプロフィールの削除口（`publisherProfilesDelete.ts`）の結合テスト。
 * 単品 `DELETE /inbox/publisher-profiles/:id` と一括 `POST .../batch-delete`。
 * 消すのは受け皿の行と画像ディレクトリだけで、Publisher 本体・覚えた対応は残ることを見る。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../test/createTestApp';
import { createInboxRouter } from './inbox';
import { INBOX_PUBLISHER_PROFILE_DIR } from '../helpers/inbox/publisherProfiles/publisherProfileStore';
import { buildThumbnailKey } from '../helpers/inbox/collectedThumbnail';
import { stubAuth } from '../test/stubAuth';
import { errorHandler } from '../middleware/errorHandler';

// platform / publisher / 受け皿を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test221.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-publisher-profiles-delete-'));

function buildApp(role: string) {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ role }));
  app.use('/api', createInboxRouter(db, dataDir));
  app.use(errorHandler);
  return app;
}
const app = buildApp('admin');
const userApp = buildApp('user');

let platformId = 0;
let seq = 0;

function iconRel(extId: string) {
  return `${INBOX_PUBLISHER_PROFILE_DIR}/${buildThumbnailKey(platformId, extId)}/icon-aaaaaaaaaaaa.png`;
}

function writeImage(rel: string) {
  const abs = path.join(dataDir, ...rel.split('/'));
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  return abs;
}

/** 受け皿の行を作る。withIcon なら画像ディレクトリの実体も置く */
async function addProfile(withIcon = true) {
  seq += 1;
  const ext = `pub-${seq}`;
  const rel = iconRel(ext);
  const abs = withIcon ? writeImage(rel) : null;
  const row = await db.collectedPublisherProfile.create({
    data: {
      platformId,
      publisherExternalId: ext,
      name: `出版社${seq}`,
      iconPath: withIcon ? rel : null,
      lastSeenAt: new Date('2026-10-02T00:00:00Z')
    }
  });
  return { row, dir: abs ? path.dirname(abs) : null };
}

const del = (id: number | string, from = app) =>
  request(from).delete(`/api/inbox/publisher-profiles/${id}`);
const batch = (body: unknown, from = app) =>
  request(from)
    .post('/api/inbox/publisher-profiles/batch-delete')
    .send(body as object);

async function clean() {
  await db.collectedPublisherProfile.deleteMany();
  await db.collectedSitePublisher.deleteMany();
  await db.publisherAlias.deleteMany();
  await db.publisher.deleteMany();
  await db.platform.deleteMany();
}

beforeEach(async () => {
  await clean();
  platformId = (await db.platform.create({ data: { name: 'テスト販売サイト' } })).id;
});

afterAll(async () => {
  await clean();
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('DELETE /api/inbox/publisher-profiles/:id', () => {
  it('200 で行が消える', async () => {
    const { row } = await addProfile();
    const res = await del(row.id);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deleted: 1 });
    expect(await db.collectedPublisherProfile.findUnique({ where: { id: row.id } })).toBeNull();
  });

  it('アイコンのディレクトリも消える', async () => {
    const { row, dir } = await addProfile();
    expect(fs.existsSync(dir!)).toBe(true);
    await del(row.id);
    expect(fs.existsSync(dir!)).toBe(false);
  });

  it('iconPath が null でも 200', async () => {
    const { row } = await addProfile(false);
    expect((await del(row.id)).status).toBe(200);
  });

  it('無い id は 404', async () => {
    expect((await del(999999)).status).toBe(404);
  });

  it('数値でない id は 404', async () => {
    expect((await del('abc')).status).toBe(404);
  });

  it('role=user は 403 で行は残る', async () => {
    const { row } = await addProfile();
    expect((await del(row.id, userApp)).status).toBe(403);
    expect(await db.collectedPublisherProfile.findUnique({ where: { id: row.id } })).not.toBeNull();
  });

  it('Publisher 本体・アイコン・読み・覚えた対応は残る', async () => {
    const { row } = await addProfile();
    const pub = await db.publisher.create({
      data: { name: '桜出版', nameReading: 'さくら', iconPath: 'publishers/icon-x.png' }
    });
    await db.collectedSitePublisher.create({
      data: { platformId, publisherExternalId: row.publisherExternalId, publisherId: pub.id }
    });
    await del(row.id);
    const after = await db.publisher.findUnique({ where: { id: pub.id } });
    expect(after?.nameReading).toBe('さくら');
    expect(after?.iconPath).toBe('publishers/icon-x.png');
    expect(await db.collectedSitePublisher.count({ where: { publisherId: pub.id } })).toBe(1);
  });
});

describe('POST /api/inbox/publisher-profiles/batch-delete', () => {
  it('指定した行だけ消える（画像も）', async () => {
    const a = await addProfile();
    const b = await addProfile();
    const c = await addProfile();
    const res = await batch({ ids: [a.row.id, b.row.id] });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deleted: 2 });
    const left = await db.collectedPublisherProfile.findMany();
    expect(left.map((r) => r.id)).toEqual([c.row.id]);
    expect(fs.existsSync(a.dir!)).toBe(false);
    expect(fs.existsSync(c.dir!)).toBe(true);
  });

  it('無い id が混ざっても deleted は実際に消えた数', async () => {
    const a = await addProfile();
    const res = await batch({ ids: [a.row.id, 999999] });
    expect(res.body).toEqual({ deleted: 1 });
  });

  it('2 回目は 0（冪等）', async () => {
    const a = await addProfile();
    await batch({ ids: [a.row.id] });
    const res = await batch({ ids: [a.row.id] });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deleted: 0 });
  });

  it('501 件は 400', async () => {
    const ids = Array.from({ length: 501 }, (_, i) => i + 1);
    expect((await batch({ ids })).status).toBe(400);
  });

  it('ボディ不正は 400', async () => {
    expect((await batch({ ids: [] })).status).toBe(400);
    expect((await batch({ ids: ['a'] })).status).toBe(400);
    expect((await batch({ ids: [1], extra: 1 })).status).toBe(400);
  });

  it('role=user は 403 で行は残る', async () => {
    const a = await addProfile();
    expect((await batch({ ids: [a.row.id] }, userApp)).status).toBe(403);
    expect(await db.collectedPublisherProfile.count()).toBe(1);
  });
});
