// @vitest-environment node
/**
 * グローバル auth ガードが外れた退行を検知する統合テスト。
 * requireAuth を含む実際の middleware スタックを組み、API ルートへの
 * 未認証アクセスが 401 になることを確認する。
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import cookieParser from 'cookie-parser';
import { createDb } from '../helpers/prismaClient';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createAuthRouter } from '../routes/auth';
import { createSetupRouter } from '../routes/setup';
import { createContentsRouter } from '../routes/contents';
import { createInboxRouter } from '../routes/inbox';
import { createRequireAuth, createOriginCheck, hashPassword } from '../helpers/auth';
import { createAccessScope } from '../middleware/accessScope';
import { createApiKeyAuth, resetApiKeyCacheForTest } from '../middleware/apiKeyAuth';
import { createApiScopeGuard } from '../middleware/apiScopeGuard';
import { generateApiKeyToken } from '../helpers/apiKeyToken';
import { serializeScopes, type ApiScope } from '../helpers/apiScopes';
import { ensureSetupToken, readSetupToken } from '../helpers/setupToken';
import { errorHandler } from '../middleware/errorHandler';

// user / session を無条件 deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../prisma/test93.db');
const db = createDb(`file:${testDbPath}`);
const dataDir = path.resolve(__dirname, '../../data');
// セットアップトークンの読み書き先。実 data/ を指すと本物のトークンを壊し得るため隔離する
const setupDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-auth-integration-'));

// index.ts の middleware スタックを再現
const authApp = express();
authApp.use(cookieParser());
authApp.use(express.json());
authApp.use('/api/auth', createAuthRouter(db));
authApp.use('/api/setup', createSetupRouter(db, setupDataDir));
const requireAuth = createRequireAuth(db);
const originCheck = createOriginCheck();
authApp.use('/api', createApiKeyAuth(db));
authApp.use('/api', requireAuth, originCheck);
authApp.use('/api', createApiScopeGuard());
// index.ts と同じく req.scope を組み立てる（集合系ルートが requireScope を呼ぶため）
authApp.use('/api', createAccessScope(db));
authApp.use('/api', createContentsRouter(db, dataDir));
authApp.use('/api', createInboxRouter(db, dataDir));
authApp.use(errorHandler);

beforeAll(async () => {
  await db.session.deleteMany();
  await db.user.deleteMany();
  const hash = await hashPassword('integration_pass');
  await db.user.create({ data: { username: 'integration', passwordHash: hash } });
  // 採録（/inbox）は role=admin でないとルータの createRequireAdmin で落ちる。
  // スコープ層だけを見たいケースと、role の関門を見たいケースを撃ち分けるために両方用意する
  await db.user.create({
    data: { username: 'integration_admin', passwordHash: hash, role: 'admin' }
  });
});

afterAll(async () => {
  await db.session.deleteMany();
  await db.user.deleteMany();
  await db.$disconnect();
  fs.rmSync(setupDataDir, { recursive: true, force: true });
});

describe('グローバル auth ガード統合テスト', () => {
  it('Cookie 無しで /api/contents に GET すると 401 を返す', async () => {
    const res = await request(authApp).get('/api/contents');
    expect(res.status).toBe(401);
  });

  it('Cookie 無しで /api/contents に POST すると 401 を返す', async () => {
    const res = await request(authApp).post('/api/contents').send({});
    expect(res.status).toBe(401);
  });

  it('ログイン後は /api/contents に 401 以外を返す', async () => {
    const agent = request.agent(authApp);
    const loginRes = await agent
      .post('/api/auth/login')
      .send({ username: 'integration', password: 'integration_pass' });
    expect(loginRes.status).toBe(200);

    const contentsRes = await agent.get('/api/contents');
    expect(contentsRes.status).not.toBe(401);
  });

  it('/api/auth/login は認証なしでアクセス可能（公開エンドポイント）', async () => {
    const res = await request(authApp)
      .post('/api/auth/login')
      .send({ username: 'wrong', password: 'wrong' });
    // 認証失敗は 401 だが、ガードの 401 ではなくログインの 401
    // 重要: requireAuth を通らずにログインルートが呼ばれること（ガードが login に干渉しない）
    expect(res.status).toBe(401);
    expect(res.body.error).toContain('パスワード');
  });

  it('/api/setup/status は認証なしでアクセス可能（公開エンドポイント）', async () => {
    // 誰もログインできない初期状態で叩く画面なので、requireAuth の手前に
    // 居ることが機能要件そのもの。ここが 401 になったらセットアップ不能
    const res = await request(authApp).get('/api/setup/status');
    expect(res.status).toBe(200);
    expect(res.body.needsSetup).toBe(false);
  });
});

/** 実スタックで API キーが Cookie の代わりに通ること（Cookie を持てない端末の経路） */
describe('API キーによる認証（実スタック）', () => {
  async function issueKey(scopes: ApiScope[], username = 'integration'): Promise<string> {
    const user = await db.user.findUniqueOrThrow({ where: { username } });
    const { token, tokenHash, prefix } = generateApiKeyToken();
    await db.apiKey.create({
      data: {
        userId: user.id,
        name: 'integration key',
        tokenHash,
        prefix,
        scopes: serializeScopes(scopes)
      }
    });
    resetApiKeyCacheForTest();
    return token;
  }

  it('Bearer ヘッダーで Cookie 無しでも通る', async () => {
    const token = await issueKey(['contents:read']);
    const res = await request(authApp).get('/api/contents').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
  });

  it('クエリキーで配信系 GET が通る', async () => {
    // フォトフレームが <img src="/api/contents/1/page/1?api_key=..."> と書ける経路。
    // 作品が無いので 404 になるが、認証・認可を抜けていることが確認できる
    const token = await issueKey(['files:read']);
    const res = await request(authApp).get(`/api/contents/999999/page/1?api_key=${token}`);
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });

  it('クエリキーは書き込みに使えない', async () => {
    const token = await issueKey(['contents:write']);
    const res = await request(authApp).post(`/api/contents?api_key=${token}`).send({});
    // クエリを資格情報として拾わないので requireAuth が 401 を出す
    expect(res.status).toBe(401);
  });

  it('スコープの無い経路は 403（fail-closed の実スタック確認）', async () => {
    const token = await issueKey(['stats:read']);
    const res = await request(authApp).get('/api/contents').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
  });

  it('API キーでは API キーの管理にも認証情報の変更にも到達できない', async () => {
    // /api/auth は createApiKeyAuth より前にマウントされ、各サブルータが
    // Cookie 専用の requireAuth を自前適用している。この配置が崩れると
    // 「キーで新しいキーを発行して権限を広げる」昇格経路ができる
    const token = await issueKey(['admin']);
    const bearer = { Authorization: `Bearer ${token}` };

    expect((await request(authApp).get('/api/auth/api-keys').set(bearer)).status).toBe(401);
    expect(
      (
        await request(authApp)
          .post('/api/auth/api-keys')
          .set(bearer)
          .send({ name: 'x', scopes: ['admin'] })
      ).status
    ).toBe(401);
    expect((await request(authApp).put('/api/auth/password').set(bearer).send({})).status).toBe(
      401
    );
    expect((await request(authApp).get('/api/auth/sessions').set(bearer)).status).toBe(401);
  });

  it('API キーでは /api/setup から admin を増やせない', async () => {
    // /api/setup も createApiKeyAuth より前にマウントされるため、キーの有無は
    // 一切効かない。唯一の門は「users が0件か」で、済みなら誰であれ 409。
    // ここが通ると「キー → 新しい admin」という昇格経路ができる
    const token = await issueKey(['admin']);
    const setupToken = await ensureSetupToken(setupDataDir);

    const res = await request(authApp)
      .post('/api/setup')
      .set('Authorization', `Bearer ${token}`)
      .send({ token: setupToken, username: 'sneaky', password: 'setuppass1' });

    expect(res.status).toBe(409);
    expect(await db.user.findUnique({ where: { username: 'sneaky' } })).toBeNull();
    // 失敗時にトークンを消さない（正規の運用者がやり直せる）
    expect(await readSetupToken(setupDataDir)).toBe(setupToken);
  });

  /**
   * 採録の投函は contents:* とは別枠の inbox:write。読み書きが分かれていること
   * （inbox:read だけのキーで投函できないこと）まで固定する — 分かれていないと、
   * 溜まった採録を見るためだけに配ったキーで投函までできてしまう。
   */
  describe('採録の投函は inbox:write を要求する', () => {
    it('inbox:write を持たないキーでは 403', async () => {
      const token = await issueKey(['contents:write']);
      const res = await request(authApp)
        .post('/api/inbox/collected')
        .set('Authorization', `Bearer ${token}`)
        .send({});
      expect(res.status).toBe(403);
      expect(res.body.error).toContain('inbox:write');
    });

    it('inbox:read だけのキーでも 403（読みと書きが分かれている）', async () => {
      const token = await issueKey(['inbox:read']);
      const res = await request(authApp)
        .post('/api/inbox/collected')
        .set('Authorization', `Bearer ${token}`)
        .send({});
      expect(res.status).toBe(403);
    });

    it('admin の inbox:write キーは認証・スコープ・role の全部を抜ける', async () => {
      const token = await issueKey(['inbox:write'], 'integration_admin');
      const res = await request(authApp)
        .post('/api/inbox/collected')
        .set('Authorization', `Bearer ${token}`)
        .send({});
      // 空ボディなので封筒スキーマが 400 で弾く。そこまで届いた＝手前の関門を全部抜けている
      expect(res.status).not.toBe(401);
      expect(res.status).not.toBe(403);
      expect(res.status).toBe(400);
      expect(Array.isArray(res.body.issues)).toBe(true);
    });

    it('role=user は inbox:write を持っていても 403（スコープとは別の関門）', async () => {
      // 採録は投函・閲覧・実体化のすべてが admin の作業。スコープが揃っていても
      // role で止まることを固定する（スコープを緩めても穴にならないことの担保）
      const token = await issueKey(['inbox:write']);
      const res = await request(authApp)
        .post('/api/inbox/collected')
        .set('Authorization', `Bearer ${token}`)
        .send({});
      expect(res.status).toBe(403);
    });

    it('admin でもスコープが無ければ 403（role とは別の関門）', async () => {
      // 逆向きの対。キーが漏れたときの被害をスコープで絞れることの担保
      const token = await issueKey(['contents:read'], 'integration_admin');
      const res = await request(authApp)
        .post('/api/inbox/collected')
        .set('Authorization', `Bearer ${token}`)
        .send({});
      expect(res.status).toBe(403);
      expect(res.body.error).toContain('inbox:write');
    });
  });
});
