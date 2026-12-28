// @vitest-environment node
/**
 * プラン一覧の投函 `POST /inbox/plans` の結合テスト（`docs/inbox-extension.md` §18）。
 * `inboxPayments.test.ts` と同じく express を手組みし、ボディ上限（413）とキーのスコープ（403）は
 * 本番と同じ部品（`mountJsonParsers` / `createApiScopeGuard`）を通して固定する。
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
import { INBOX_PLANS_JSON_LIMIT_BYTES, mountJsonParsers } from '../helpers/jsonBodyParsers';
import type { ApiScope } from '../helpers/apiScopes';

// platform / creator / subscriptionPlan / collectedPlan を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test199.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-plans-'));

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

function body(over: Record<string, unknown> = {}) {
  return {
    platform: PLATFORM,
    creator: { externalId: 'c1', name: '支払先A' },
    plans: [{ externalId: 'p1', name: 'スタンダード', fee: 500, currency: 'JPY' }],
    ...over
  };
}

const post = (a: express.Express, b: unknown) =>
  request(a)
    .post('/api/inbox/plans')
    .send(b as object);

async function clean() {
  await db.collectedPlan.deleteMany();
  await db.collectedPayeeCreator.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.platform.deleteMany();
  await db.creator.deleteMany();
}

beforeEach(async () => {
  await clean();
  await db.platform.create({ data: { name: PLATFORM } });
});

afterAll(async () => {
  await clean();
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('POST /api/inbox/plans', () => {
  it('保存して応答の形を返す（対応が無ければ creatorId / plans は null）', async () => {
    const res = await post(app, body());
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      received: 1,
      created: 1,
      updated: 0,
      unchanged: 0,
      gone: 0,
      creatorId: null,
      plans: null,
      banners: { written: 0, failed: 0 }
    });
    expect((await post(app, body())).body).toMatchObject({ created: 0, unchanged: 1 });
  });

  it('対応があればマスタへ反映し、creatorId と plans の件数を返す', async () => {
    const platform = await db.platform.findUniqueOrThrow({ where: { name: PLATFORM } });
    const creator = await db.creator.create({ data: { name: '作者' } });
    await db.collectedPayeeCreator.create({
      data: { platformId: platform.id, payeeExternalId: 'c1', creatorId: creator.id }
    });
    const res = await post(app, body());
    expect(res.body.creatorId).toBe(creator.id);
    expect(res.body.plans).toEqual({
      created: 1,
      updated: 0,
      bound: 0,
      renameSkipped: [],
      conflicts: []
    });
  });

  it('plans が空なら 400（issues を返し、何も書かない）', async () => {
    const res = await post(app, body({ plans: [] }));
    expect(res.status).toBe(400);
    expect(Array.isArray(res.body.issues)).toBe(true);
    expect(await db.collectedPlan.count()).toBe(0);
  });

  it('未知キー・externalId の重複は 400', async () => {
    expect((await post(app, body({ unknown: 1 }))).status).toBe(400);
    const dup = { externalId: 'p1', name: 'x', fee: 1, currency: 'JPY' };
    expect((await post(app, body({ plans: [dup, dup] }))).status).toBe(400);
  });

  it('未登録の platform は仮登録（subscription）して受け、応答に platformProvisional: true を付ける', async () => {
    const res = await post(app, body({ platform: '未登録' }));

    expect(res.status).toBe(200);
    expect(res.body.platformProvisional).toBe(true);
    const p = await db.platform.findUniqueOrThrow({ where: { name: '未登録' } });
    expect(p).toMatchObject({ provisional: true, sourceName: '未登録', type: 'subscription' });
    await db.platform.delete({ where: { id: p.id } });
  });

  it('画像が駄目なら 400 で何も書かない', async () => {
    const plans = [{ externalId: 'p1', name: 'x', fee: 1, currency: 'JPY', image: 'AAAA' }];
    const res = await post(app, body({ plans }));
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('plans[0].image');
    expect(await db.collectedPlan.count()).toBe(0);
  });

  it('3 MiB を超えても 16 MiB までは届く（バリデーションの 400 になる＝ボディは読めている）', async () => {
    const res = await post(app, body({ pad: 'x'.repeat(4 * 1024 * 1024) }));
    expect(res.status).toBe(400);
  });

  it('16 MiB を超えたら 413（500 にならない）', async () => {
    const res = await post(app, body({ pad: 'x'.repeat(INBOX_PLANS_JSON_LIMIT_BYTES + 1024) }));
    expect(res.status).toBe(413);
  });

  it('admin 以外の Cookie セッションは 403', async () => {
    expect((await post(buildApp({ role: 'user' }), body())).status).toBe(403);
  });
});

describe('スコープ（API キー）', () => {
  it('inbox:write のキーは POST できる', async () => {
    expect((await post(buildApp({ scopes: ['inbox:write'] }), body())).status).toBe(200);
  });

  it('inbox:read / money:read のキーは 403', async () => {
    expect((await post(buildApp({ scopes: ['inbox:read'] }), body())).status).toBe(403);
    expect((await post(buildApp({ scopes: ['money:read'] }), body())).status).toBe(403);
  });
});
