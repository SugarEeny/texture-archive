// @vitest-environment node
/**
 * クリエイターのプロフィールの投函 `POST /inbox/creator-profiles` の結合テスト（§20）。
 * `inboxPlans.test.ts` と同じく express を手組みし、ボディ上限とキーのスコープ（403）は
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

// platform / creator / 受け皿を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test205.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-creator-profiles-'));

const PLATFORM = 'テスト支援サイト';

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

function body(creator: Record<string, unknown> = {}, over: Record<string, unknown> = {}) {
  return { platform: PLATFORM, creator: { externalId: 'c1', name: '作者A', ...creator }, ...over };
}

const post = (a: express.Express, b: unknown) =>
  request(a)
    .post('/api/inbox/creator-profiles')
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
  await db.collectedCreatorProfile.deleteMany();
  await db.collectedPayeeCreator.deleteMany();
  await db.platform.deleteMany();
  await db.creator.deleteMany();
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

describe('POST /api/inbox/creator-profiles', () => {
  it('対応が無ければ 200 で created・creatorId null・reflection null', async () => {
    const res = await post(app, body({ links: ['https://a.example/'] }));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ outcome: 'created', creatorId: null, reflection: null });
    expect(await db.collectedCreatorProfile.count()).toBe(1);
  });

  it('対応があれば reflection が入り、Creator が埋まる', async () => {
    const creator = await db.creator.create({ data: { name: '作者' } });
    await db.collectedPayeeCreator.create({
      data: { platformId, payeeExternalId: 'c1', creatorId: creator.id }
    });
    const res = await post(app, body({ icon: await png(), links: ['https://a.example/'] }));
    expect(res.status).toBe(200);
    expect(res.body.creatorId).toBe(creator.id);
    // §20 の契約どおり画像の欄は文字列。内部で覚える画像の印（nextHash）は応答に出さない
    expect(res.body.reflection).toEqual({
      icon: 'written',
      cover: 'none',
      adult: 'none',
      links: { added: 1, skipped: 0, failed: false }
    });
    expect(JSON.stringify(res.body)).not.toContain('nextHash');
    expect((await post(app, body({ links: ['https://a.example/'] }))).body.outcome).toBe(
      'unchanged'
    );
  });

  it('形式違反（未知キー・必須欠け）は 400 で issues を返す', async () => {
    const res = await post(app, body({ profileImages: [] }));
    expect(res.status).toBe(400);
    expect(Array.isArray(res.body.issues)).toBe(true);
    expect((await post(app, { platform: PLATFORM })).status).toBe(400);
  });

  it('画像が駄目なら 400 で何も書かない', async () => {
    const res = await post(app, body({ icon: 'AAAA' }));
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('creator.icon');
    expect(await db.collectedCreatorProfile.count()).toBe(0);
  });

  it('未登録の platform は仮登録（subscription）して受け、応答に platformProvisional: true を付ける', async () => {
    const res = await post(app, body({}, { platform: '未登録' }));

    expect(res.status).toBe(200);
    expect(res.body.platformProvisional).toBe(true);
    const p = await db.platform.findUniqueOrThrow({ where: { name: '未登録' } });
    expect(p).toMatchObject({ provisional: true, sourceName: '未登録', type: 'subscription' });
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
