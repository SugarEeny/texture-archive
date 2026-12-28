// @vitest-environment node
/**
 * `GET /inbox/publishers`（届いたパブリッシャーの一覧）と
 * `GET /inbox/publisher-profiles/:id/icon`（受け皿の画像の配信）の結合テスト。
 * 行の組み立て・入る項目の規則は mergePublisherInbox / planPublisherFill のテストが持つ。
 * ここは読み出しの配線（対応表・候補）と、配信の安全策、スコープを見る。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../test/createTestApp';
import { createInboxRouter } from './inbox';
import { stubAuth } from '../test/stubAuth';
import { errorHandler } from '../middleware/errorHandler';
import { createApiScopeGuard } from '../middleware/apiScopeGuard';
import type { ApiScope } from '../helpers/apiScopes';
import type { PublisherInboxResponse } from '../helpers/inbox/publisherInbox/publisherInboxDtoTypes';

// platform / publisher / 受け皿を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test220.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-publishers-'));

function buildApp(opts: { scopes?: ApiScope[]; role?: string } = {}) {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ role: opts.role ?? 'admin' }));
  if (opts.scopes) {
    const scopes = opts.scopes;
    app.use('/api', (req, _res, next) => {
      req.apiKey = { id: 'k1', scopes, via: 'header' };
      next();
    });
    app.use('/api', createApiScopeGuard());
  }
  app.use('/api', createInboxRouter(db, dataDir));
  app.use(errorHandler);
  return app;
}
const app = buildApp();

const ICON_REL = '.inbox/publisher-profiles/k1/icon-aaaaaaaaaaaa.png';
const BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

let platformId = 0;

function writeImage(rel: string) {
  const abs = path.join(dataDir, ...rel.split('/'));
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, BYTES);
}

function addProfile(over: Record<string, unknown> = {}) {
  return db.collectedPublisherProfile.create({
    data: {
      platformId,
      publisherExternalId: 'pub-1',
      name: '桜出版',
      lastSeenAt: new Date('2026-10-02T00:00:00Z'),
      ...over
    } as never
  });
}

const list = (from = app) => request(from).get('/api/inbox/publishers');
const icon = (id: number | string, from = app) =>
  request(from).get(`/api/inbox/publisher-profiles/${id}/icon`);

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

describe('GET /api/inbox/publishers', () => {
  it('空なら items は空配列', async () => {
    const res = await list();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [] });
  });

  it('対応も同名も無い行は remembered / candidate / fill が null', async () => {
    const p = await addProfile({ nameReading: 'さくらしゅっぱん', iconPath: ICON_REL });
    const body = (await list()).body as PublisherInboxResponse;
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({
      profileId: p.id,
      platformId,
      platform: 'テスト販売サイト',
      externalId: 'pub-1',
      name: '桜出版',
      nameReading: 'さくらしゅっぱん',
      remembered: null,
      candidate: null,
      fill: null
    });
    expect(body.items[0].iconUrl).toBe(
      `/api/inbox/publisher-profiles/${p.id}/icon?v=icon-aaaaaaaaaaaa.png`
    );
  });

  it('同名の Publisher があれば candidate（via=name）と、確定で入る項目を返す', async () => {
    const pub = await db.publisher.create({ data: { name: '桜出版' } });
    await addProfile({ nameReading: 'さくらしゅっぱん', iconPath: ICON_REL });
    const [item] = ((await list()).body as PublisherInboxResponse).items;
    expect(item.remembered).toBeNull();
    expect(item.candidate).toEqual({ id: pub.id, name: '桜出版', via: 'name' });
    expect(item.fill).toMatchObject({ icon: true, nameReading: true });
  });

  it('別名で引けた候補は via=alias', async () => {
    const pub = await db.publisher.create({ data: { name: '本体社' } });
    await db.publisherAlias.create({ data: { name: '桜出版', publisherId: pub.id } });
    await addProfile();
    const [item] = ((await list()).body as PublisherInboxResponse).items;
    expect(item.candidate).toEqual({ id: pub.id, name: '本体社', via: 'alias' });
  });

  it('覚えた対応がある行は remembered を返し、同名の別 Publisher を候補に出さない', async () => {
    const remembered = await db.publisher.create({ data: { name: '覚えた先' } });
    await db.publisher.create({ data: { name: '桜出版' } });
    await db.collectedSitePublisher.create({
      data: { platformId, publisherExternalId: 'pub-1', publisherId: remembered.id }
    });
    await addProfile();
    const [item] = ((await list()).body as PublisherInboxResponse).items;
    expect(item.remembered).toEqual({ id: remembered.id, name: '覚えた先' });
    expect(item.candidate).toBeNull();
    expect(item.fill).not.toBeNull();
  });

  it('最後に届いた時刻の新しい順に並ぶ', async () => {
    await addProfile({ publisherExternalId: 'old', lastSeenAt: new Date('2026-10-01T00:00:00Z') });
    await addProfile({ publisherExternalId: 'new', lastSeenAt: new Date('2026-10-03T00:00:00Z') });
    const { items } = (await list()).body as PublisherInboxResponse;
    expect(items.map((i) => i.externalId)).toEqual(['new', 'old']);
  });
});

describe('GET /api/inbox/publisher-profiles/:id/icon', () => {
  it('受け皿の画像を Content-Type 固定 + nosniff で返す', async () => {
    writeImage(ICON_REL);
    const p = await addProfile({ iconPath: ICON_REL });
    const res = await icon(p.id);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.from(res.body as Buffer).equals(BYTES)).toBe(true);
  });

  it('画像の無い行・存在しない id・数値でない id は 404', async () => {
    const p = await addProfile();
    expect((await icon(p.id)).status).toBe(404);
    expect((await icon(999999)).status).toBe(404);
    expect((await icon('abc')).status).toBe(404);
  });

  it('実体が無ければ 404', async () => {
    const p = await addProfile({ iconPath: '.inbox/publisher-profiles/k2/icon-bbbbbbbbbbbb.png' });
    expect((await icon(p.id)).status).toBe(404);
  });

  it('受け皿の外を指すパスは 400', async () => {
    const p = await addProfile({ iconPath: '../outside.png' });
    expect((await icon(p.id)).status).toBe(400);
  });
});

describe('スコープ', () => {
  it('inbox:read の API キーなら一覧も画像も 200', async () => {
    writeImage(ICON_REL);
    const p = await addProfile({ iconPath: ICON_REL });
    const a = buildApp({ scopes: ['inbox:read'] });
    expect((await list(a)).status).toBe(200);
    expect((await icon(p.id, a)).status).toBe(200);
  });

  it('別のスコープでは 403', async () => {
    const p = await addProfile({ iconPath: ICON_REL });
    const a = buildApp({ scopes: ['money:read'] });
    expect((await list(a)).status).toBe(403);
    expect((await icon(p.id, a)).status).toBe(403);
  });

  it('admin でないセッションは 403', async () => {
    expect((await list(buildApp({ role: 'viewer' }))).status).toBe(403);
  });
});
