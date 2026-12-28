// @vitest-environment node
/**
 * パブリッシャーのプロフィールの投函 `POST /inbox/publisher-profiles` の結合テスト（§21）。
 * `inboxCreatorProfiles.test.ts` と同じく express を手組みし、ボディ上限とキーのスコープ（403）は
 * 本番と同じ部品（`mountJsonParsers` / `createApiScopeGuard`）を通して固定する。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { createTestDb } from '../test/createTestApp';
import { createInboxRouter } from './inbox';
import { stubAuth } from '../test/stubAuth';
import { errorHandler } from '../middleware/errorHandler';
import { createApiScopeGuard } from '../middleware/apiScopeGuard';
import { mountJsonParsers } from '../helpers/jsonBodyParsers';
import type { ApiScope } from '../helpers/apiScopes';

// platform / publisher / 受け皿を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test217.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-publisher-profiles-'));

const PLATFORM = 'テスト買い切りサイト';

function buildApp(opts: { role?: string; scopes?: ApiScope[] } = {}) {
  const app = express();
  mountJsonParsers(app);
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

function body(publisher: Record<string, unknown> = {}, over: Record<string, unknown> = {}) {
  return {
    platform: PLATFORM,
    publisher: { externalId: 'RG001', name: 'サークルA', ...publisher },
    ...over
  };
}

const post = (a: express.Express, b: unknown) =>
  request(a)
    .post('/api/inbox/publisher-profiles')
    .send(b as object);

const png = async () =>
  (
    await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 9, g: 0, b: 0 } }
    })
      .png()
      .toBuffer()
  ).toString('base64');

async function clean() {
  await db.collectedPublisherProfile.deleteMany();
  await db.collectedSitePublisher.deleteMany();
  await db.platform.deleteMany();
  await db.publisher.deleteMany();
}

let platformId = 0;
beforeEach(async () => {
  await clean();
  platformId = (await db.platform.create({ data: { name: PLATFORM } })).id;
});

afterAll(async () => {
  await clean();
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('POST /api/inbox/publisher-profiles', () => {
  it('対応が無ければ 200 で created・publisherId null・reflection null', async () => {
    const res = await post(app, body({ nameReading: 'さーくる' }));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ outcome: 'created', publisherId: null, reflection: null });
    expect(await db.collectedPublisherProfile.count()).toBe(1);
    // Publisher は自動作成しない
    expect(await db.publisher.count()).toBe(0);
  });

  it('対応があれば reflection が入り、Publisher が埋まる。sha256 は応答に出ない', async () => {
    const publisher = await db.publisher.create({ data: { name: 'サークル' } });
    await db.collectedSitePublisher.create({
      data: { platformId, publisherExternalId: 'RG001', publisherId: publisher.id }
    });
    const res = await post(app, body({ icon: await png(), nameReading: 'さーくる' }));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      outcome: 'created',
      publisherId: publisher.id,
      reflection: { icon: 'written', nameReading: 'written' }
    });
    expect(JSON.stringify(res.body)).not.toMatch(/hash|nextHash|sha256/i);
    const after = await db.publisher.findUniqueOrThrow({ where: { id: publisher.id } });
    expect(after.iconPath).not.toBeNull();
    expect(after.nameReading).toBe('さーくる');
    const again = await post(app, body({ icon: await png(), nameReading: 'さーくる' }));
    expect(again.body.outcome).toBe('unchanged');
  });

  it('形式違反（未知キー・cover・空文字・必須欠け）は 400 で issues を返す', async () => {
    for (const publisher of [{ extra: 1 }, { cover: 'AAAA' }, { name: '' }, { nameReading: '' }]) {
      const res = await post(app, body(publisher));
      expect(res.status).toBe(400);
      expect(Array.isArray(res.body.issues)).toBe(true);
      expect(res.body.issues.length).toBeGreaterThan(0);
    }
    expect((await post(app, { platform: PLATFORM })).status).toBe(400);
    expect(await db.collectedPublisherProfile.count()).toBe(0);
  });

  it('画像が駄目なら 400 で何も書かない', async () => {
    const res = await post(app, body({ icon: 'AAAA' }));
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('publisher.icon');
    expect(await db.collectedPublisherProfile.count()).toBe(0);
  });

  it('未登録の platform は仮登録（purchase）して受け、応答に platformProvisional: true を付ける', async () => {
    const res = await post(app, body({}, { platform: '未登録' }));

    expect(res.status).toBe(200);
    expect(res.body.platformProvisional).toBe(true);
    const p = await db.platform.findUniqueOrThrow({ where: { name: '未登録' } });
    expect(p).toMatchObject({ provisional: true, sourceName: '未登録', type: 'purchase' });
    await db.platform.delete({ where: { id: p.id } });
  });

  it('admin 以外の Cookie セッションは 403', async () => {
    expect((await post(buildApp({ role: 'user' }), body())).status).toBe(403);
  });
});

describe('スコープ（API キー）', () => {
  it('inbox:write のキーは POST できる', async () => {
    expect((await post(buildApp({ scopes: ['inbox:write'] }), body())).status).toBe(200);
  });

  it('inbox:write を持たないキーは 403', async () => {
    expect((await post(buildApp({ scopes: ['inbox:read'] }), body())).status).toBe(403);
    expect((await post(buildApp({ scopes: ['money:read'] }), body())).status).toBe(403);
  });
});
