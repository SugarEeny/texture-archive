// @vitest-environment node
/**
 * `POST /inbox/site-publishers/remember`（採録のパブリッシャーのサイト上の ID → Publisher の対応を覚える）の
 * 結合テスト。本番の `createInboxRouter` と `createApiScopeGuard` を通して、登録とスコープも固定する。
 */
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import request from 'supertest';
import express from 'express';
import { createTestDb } from '../../test/createTestApp';
import { stubAuth } from '../../test/stubAuth';
import { errorHandler } from '../../middleware/errorHandler';
import { createApiScopeGuard } from '../../middleware/apiScopeGuard';
import type { ApiScope } from '../../helpers/apiScopes';
import { createInboxRouter } from '.';
import { savePublisherProfileImage } from '../../helpers/inbox/publisherProfiles/publisherProfileStore';

// 反映が呼ばれた回数と、失敗の再現（本物は throw しない関数なので、呼び出し側の保険を確かめる）
const spy = vi.hoisted(() => ({ calls: [] as number[], failNext: false }));
vi.mock('../../helpers/inbox/publisherProfiles/reflectPublisherProfiles', async (importActual) => {
  const actual =
    await importActual<
      typeof import('../../helpers/inbox/publisherProfiles/reflectPublisherProfiles')
    >();
  return {
    ...actual,
    reflectProfilesForPublisher: (
      ...args: Parameters<typeof actual.reflectProfilesForPublisher>
    ) => {
      spy.calls.push(args[2]);
      if (spy.failNext) {
        spy.failNext = false;
        return Promise.reject(new Error('反映の失敗（テスト）'));
      }
      return actual.reflectProfilesForPublisher(...args);
    }
  };
});

// 対応表 / platform / publisher を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test218.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-site-publisher-remember-'));

let platformId = 0;
let publisherA = 0;
let publisherB = 0;

function buildApp(opts: { role?: string; scopes?: ApiScope[] } = {}) {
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

const post = (b: unknown, a: express.Express = app) =>
  request(a)
    .post('/api/inbox/site-publishers/remember')
    .send(b as object);
const body = (over: Record<string, unknown> = {}) => ({
  platformId,
  publisherExternalId: 'RG001',
  publisherId: publisherA,
  ...over
});
const mappings = () => db.collectedSitePublisher.findMany();

async function clean() {
  await db.collectedPublisherProfile.deleteMany();
  await db.collectedSitePublisher.deleteMany();
  await db.publisher.deleteMany();
  await db.platform.deleteMany();
}

/** 受け皿にアイコンと読みを溜める（対応はまだ無い） */
async function stashProfile() {
  const bytes = await sharp({
    create: { width: 64, height: 64, channels: 3, background: { r: 9, g: 0, b: 0 } }
  })
    .png()
    .toBuffer();
  const saved = await savePublisherProfileImage(dataDir, platformId, 'RG001', 'icon', {
    bytes,
    format: 'png'
  });
  await db.collectedPublisherProfile.create({
    data: {
      platformId,
      publisherExternalId: 'RG001',
      name: 'サークル',
      nameReading: 'さーくる',
      iconPath: saved.path,
      lastSeenAt: new Date()
    }
  });
}

beforeEach(async () => {
  await clean();
  spy.calls = [];
  spy.failNext = false;
  platformId = (await db.platform.create({ data: { name: '対応テストPF' } })).id;
  publisherA = (await db.publisher.create({ data: { name: 'サークルA' } })).id;
  publisherB = (await db.publisher.create({ data: { name: 'サークルB' } })).id;
});

afterAll(async () => {
  await clean();
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('POST /api/inbox/site-publishers/remember', () => {
  it('created: 対応を書き、結ばれた受け皿の画像と読みが空の Publisher に入る', async () => {
    await stashProfile();
    const res = await post(body());
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ outcome: 'created' });
    expect(await mappings()).toHaveLength(1);
    const p = await db.publisher.findUniqueOrThrow({ where: { id: publisherA } });
    expect(p.iconPath).not.toBeNull();
    expect(p.nameReading).toBe('さーくる');
  });

  it('unchanged: 同じ対応なら書かず、反映も呼ばない（人が消した値が戻らない）', async () => {
    await stashProfile();
    await post(body());
    await db.publisher.update({ where: { id: publisherA }, data: { nameReading: null } });
    spy.calls = [];

    const res = await post(body());

    expect(res.body).toEqual({ outcome: 'unchanged' });
    expect(spy.calls).toEqual([]);
    expect(
      (await db.publisher.findUniqueOrThrow({ where: { id: publisherA } })).nameReading
    ).toBeNull();
  });

  it('updated: 別の Publisher へ付け替わり、新しい側へ反映される', async () => {
    await stashProfile();
    await post(body());

    const res = await post(body({ publisherId: publisherB }));

    expect(res.body).toEqual({ outcome: 'updated' });
    expect((await mappings())[0].publisherId).toBe(publisherB);
    expect(spy.calls).toContain(publisherB);
    const b = await db.publisher.findUniqueOrThrow({ where: { id: publisherB } });
    expect(b.iconPath).not.toBeNull();
    expect(b.nameReading).toBe('さーくる');
  });

  it('受け皿が無くても created で成功する', async () => {
    expect((await post(body())).body).toEqual({ outcome: 'created' });
  });

  it('反映が失敗しても成功を返し、対応は書かれている', async () => {
    spy.failNext = true;
    const res = await post(body());
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ outcome: 'created' });
    expect(await mappings()).toHaveLength(1);
  });

  it('存在しない platform / publisher は 404 で何も書かない', async () => {
    expect((await post(body({ platformId: platformId + 9999 }))).status).toBe(404);
    expect((await post(body({ publisherId: publisherB + 9999 }))).status).toBe(404);
    expect(await mappings()).toHaveLength(0);
    expect(spy.calls).toEqual([]);
  });

  it('不正なボディ（未知キー・空・0 以下・型違い）は 400 で何も書かない', async () => {
    for (const bad of [
      body({ extra: 1 }),
      body({ publisherExternalId: ' ' }),
      body({ publisherId: 0 }),
      body({ platformId: '1' }),
      { platformId }
    ]) {
      expect((await post(bad)).status).toBe(400);
    }
    expect(await mappings()).toHaveLength(0);
  });

  it('publisherExternalId は trim + NFC して覚える', async () => {
    await post(body({ publisherExternalId: ' RG001 ' }));
    expect((await mappings())[0].publisherExternalId).toBe('RG001');
  });

  it('admin 以外の Cookie セッションは 403', async () => {
    expect((await post(body(), buildApp({ role: 'user' }))).status).toBe(403);
  });
});

describe('スコープ（API キー）', () => {
  it('master:write のキーは POST できる', async () => {
    expect((await post(body(), buildApp({ scopes: ['master:write'] }))).status).toBe(200);
  });

  it('master:write を持たないキーは 403', async () => {
    expect((await post(body(), buildApp({ scopes: ['inbox:write'] }))).status).toBe(403);
    expect((await post(body(), buildApp({ scopes: ['inbox:read'] }))).status).toBe(403);
  });
});
