// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import { createUsersRouter } from './users';
import { hashPassword, verifyPassword } from '../helpers/auth';
import { errorHandler } from '../middleware/errorHandler';
import type { Request, Response, NextFunction } from 'express';

// user を deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../prisma/test35.db');
const db = createDb(`file:${testDbPath}`);

// createTestApp は errorHandler を routes より先に登録する作りのため使えない。
// auth.test.ts と同じく express を手組みする
let currentUser: { id: string; username: string; role: string } | null = null;
// API キー経由のリクエストを模す（本番では createApiKeyAuth が req.user にキーの持ち主を載せ、req.apiKey も載せる）
let currentApiKey: Express.Request['apiKey'] = undefined;

const app = express();
app.use(cookieParser());
app.use(express.json());
app.use((req: Request, _res: Response, next: NextFunction) => {
  if (currentUser) req.user = currentUser;
  if (currentApiKey) req.apiKey = currentApiKey;
  next();
});
// requireAdmin はルータ内で '/users' にスコープされている。ここでは付けない
app.use('/api', createUsersRouter(db));
// ルータを素通りする他の /api ルートが巻き込まれないことを確認するためのダミー
app.get('/api/other', (_req, res) => {
  res.json({ ok: true });
});
app.use(errorHandler);

let adminId: string;

const clean = async () => {
  await db.session.deleteMany();
  await db.userMaturityAllow.deleteMany();
  await db.user.deleteMany();
};

beforeEach(async () => {
  await clean();
  const hash = await hashPassword('adminpassword');
  const admin = await db.user.create({
    data: { username: 'root', passwordHash: hash, role: 'admin' }
  });
  adminId = admin.id;
  currentUser = { id: admin.id, username: admin.username, role: 'admin' };
});

afterEach(async () => {
  currentUser = null;
  currentApiKey = undefined;
  await clean();
});

describe('GET /api/users', () => {
  it('ユーザー一覧を返し passwordHash を含めない', async () => {
    await db.user.create({ data: { username: 'bob', passwordHash: 'x' } });
    const res = await request(app).get('/api/users');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    for (const u of res.body) {
      expect(u.passwordHash).toBeUndefined();
      expect(typeof u.role).toBe('string');
    }
  });

  it('非 admin は 403', async () => {
    currentUser = { id: 'x', username: 'bob', role: 'user' };
    const res = await request(app).get('/api/users');
    expect(res.status).toBe(403);
  });

  it('未認証は 401', async () => {
    currentUser = null;
    const res = await request(app).get('/api/users');
    expect(res.status).toBe(401);
  });

  // requireAdmin を router.use(mw) で付けると、本ルータにマッチしない /api
  // リクエストまで 403 になる（Express の router.use は素通り要求も通るため）
  it('users 以外の /api ルートは admin ガードに巻き込まれない', async () => {
    currentUser = { id: 'x', username: 'bob', role: 'user' };
    const res = await request(app).get('/api/other');
    expect(res.status).toBe(200);
  });
});

describe('POST /api/users', () => {
  it('ユーザーを作成しパスワードをハッシュ化して保存する', async () => {
    const res = await request(app)
      .post('/api/users')
      .send({ username: 'alice', password: 'alicepassword', role: 'user' });
    expect(res.status).toBe(201);
    expect(res.body.username).toBe('alice');
    expect(res.body.role).toBe('user');
    expect(res.body.passwordHash).toBeUndefined();

    const saved = await db.user.findUnique({ where: { username: 'alice' } });
    expect(saved?.passwordHash).not.toBe('alicepassword');
    expect(await verifyPassword('alicepassword', saved!.passwordHash)).toBe(true);
  });

  it('username 重複は 409', async () => {
    await db.user.create({ data: { username: 'alice', passwordHash: 'x' } });
    const res = await request(app)
      .post('/api/users')
      .send({ username: 'alice', password: 'alicepassword' });
    expect(res.status).toBe(409);
  });

  it('password が8文字未満なら 400', async () => {
    const res = await request(app)
      .post('/api/users')
      .send({ username: 'alice', password: 'short' });
    expect(res.status).toBe(400);
  });

  it('username が空なら 400', async () => {
    const res = await request(app).post('/api/users').send({ password: 'alicepassword' });
    expect(res.status).toBe(400);
  });

  it('role に不正値を渡すと 400', async () => {
    const res = await request(app)
      .post('/api/users')
      .send({ username: 'alice', password: 'alicepassword', role: 'superadmin' });
    expect(res.status).toBe(400);
  });

  it('role 省略時は user になる', async () => {
    const res = await request(app)
      .post('/api/users')
      .send({ username: 'alice', password: 'alicepassword' });
    expect(res.status).toBe(201);
    expect(res.body.role).toBe('user');
  });
});

describe('PUT /api/users/:id', () => {
  let bobId: string;

  beforeEach(async () => {
    const bob = await db.user.create({ data: { username: 'bob', passwordHash: 'x' } });
    bobId = bob.id;
  });

  it('username と role を更新できる', async () => {
    const res = await request(app).put(`/api/users/${bobId}`).send({ username: 'bobby' });
    expect(res.status).toBe(200);
    expect(res.body.username).toBe('bobby');
  });

  it('パスワードを強制リセットすると対象ユーザーの全セッションが失効する', async () => {
    await db.session.create({
      data: { id: 'sess-bob', userId: bobId, expiresAt: new Date(Date.now() + 100000) }
    });
    const res = await request(app).put(`/api/users/${bobId}`).send({ password: 'newpassword12' });
    expect(res.status).toBe(200);

    expect(await db.session.count({ where: { userId: bobId } })).toBe(0);
    const saved = await db.user.findUnique({ where: { id: bobId } });
    expect(await verifyPassword('newpassword12', saved!.passwordHash)).toBe(true);
  });

  it('無効化すると disabledAt が立ち、全セッションが失効する', async () => {
    await db.session.create({
      data: { id: 'sess-bob2', userId: bobId, expiresAt: new Date(Date.now() + 100000) }
    });
    const res = await request(app).put(`/api/users/${bobId}`).send({ disabled: true });
    expect(res.status).toBe(200);
    expect(res.body.disabledAt).not.toBeNull();
    expect(await db.session.count({ where: { userId: bobId } })).toBe(0);
  });

  it('無効化を解除できる', async () => {
    await db.user.update({ where: { id: bobId }, data: { disabledAt: new Date() } });
    const res = await request(app).put(`/api/users/${bobId}`).send({ disabled: false });
    expect(res.status).toBe(200);
    expect(res.body.disabledAt).toBeNull();
  });

  // 最後の admin を降格させると、誰も管理操作できない DB になる。
  // 自分自身への操作は別のガード（下の describe）が先に止めるので、操作者は DB 上の最後の admin とは別人にする
  it('最後の admin を user へ降格させると 409', async () => {
    currentUser = { id: 'operator', username: 'operator', role: 'admin' };
    const res = await request(app).put(`/api/users/${adminId}`).send({ role: 'user' });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('最後の管理者は降格・無効化・削除できません');
    const still = await db.user.findUnique({ where: { id: adminId } });
    expect(still?.role).toBe('admin');
  });

  it('admin が2人居れば降格できる', async () => {
    const other = await db.user.create({
      data: { username: 'admin2', passwordHash: 'x', role: 'admin' }
    });
    const res = await request(app).put(`/api/users/${other.id}`).send({ role: 'user' });
    expect(res.status).toBe(200);
    expect(res.body.role).toBe('user');
  });

  // 無効化も admin を実質0人にするため降格と同じ扱いにする
  it('最後の admin を無効化すると 409', async () => {
    currentUser = { id: 'operator', username: 'operator', role: 'admin' };
    const res = await request(app).put(`/api/users/${adminId}`).send({ disabled: true });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('最後の管理者は降格・無効化・削除できません');
    expect((await db.user.findUnique({ where: { id: adminId } }))?.disabledAt).toBeNull();
  });

  it('他の admin の無効化は、admin が複数居れば従来どおり通る', async () => {
    const other = await db.user.create({
      data: { username: 'admin2', passwordHash: 'x', role: 'admin' }
    });
    const res = await request(app).put(`/api/users/${other.id}`).send({ disabled: true });
    expect(res.status).toBe(200);
    expect(res.body.disabledAt).not.toBeNull();
  });

  it('role に不正値を渡すと 400', async () => {
    const res = await request(app).put(`/api/users/${bobId}`).send({ role: 'root' });
    expect(res.status).toBe(400);
  });

  it('password が8文字未満なら 400', async () => {
    const res = await request(app).put(`/api/users/${bobId}`).send({ password: 'abc' });
    expect(res.status).toBe(400);
  });

  // ホワイトリスト方式でないと id や passwordHash を直接書き換えられてしまう
  it('id / passwordHash / createdAt は受け付けない', async () => {
    const res = await request(app)
      .put(`/api/users/${bobId}`)
      .send({ id: 'hacked', passwordHash: 'plaintext', createdAt: '2000-01-01T00:00:00.000Z' });
    expect(res.status).toBe(200);

    const saved = await db.user.findUnique({ where: { id: bobId } });
    expect(saved).not.toBeNull();
    expect(saved?.passwordHash).toBe('x');
  });

  it('存在しない id は 404', async () => {
    const res = await request(app).put('/api/users/nonexistent').send({ username: 'x' });
    expect(res.status).toBe(404);
  });

  it('非 admin は 403', async () => {
    currentUser = { id: bobId, username: 'bob', role: 'user' };
    const res = await request(app).put(`/api/users/${bobId}`).send({ username: 'bobby' });
    expect(res.status).toBe(403);
  });
});

// 自分自身の無効化・降格は止める（削除の「自分自身は削除できません」と同じ並び）。
// admin が複数居ても止めるので、assertNotLastAdmin より先に判定する
describe('PUT /api/users/:id 自分自身への操作', () => {
  const sessionFor = (userId: string) =>
    db.session.create({
      data: { id: `sess-${userId}`, userId, expiresAt: new Date(Date.now() + 100000) }
    });

  // 最後の admin ガードに頼らず自分のガードだけを試せるよう、admin をもう 1 人置く
  let admin2Id: string;
  beforeEach(async () => {
    const admin2 = await db.user.create({
      data: { username: 'admin2', passwordHash: 'x', role: 'admin' }
    });
    admin2Id = admin2.id;
  });

  it('自分を無効化すると 409（admin が複数居ても）。DB もセッションも変えない', async () => {
    await sessionFor(adminId);
    const res = await request(app).put(`/api/users/${adminId}`).send({ disabled: true });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('自分自身は無効化できません');
    const saved = await db.user.findUnique({ where: { id: adminId } });
    expect(saved?.disabledAt).toBeNull();
    expect(await db.session.count({ where: { userId: adminId } })).toBe(1);
  });

  it('自分を降格すると 409（admin が複数居ても）。DB もセッションも変えない', async () => {
    await sessionFor(adminId);
    const res = await request(app).put(`/api/users/${adminId}`).send({ role: 'user' });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('自分自身は降格できません');
    const saved = await db.user.findUnique({ where: { id: adminId } });
    expect(saved?.role).toBe('admin');
    expect(await db.session.count({ where: { userId: adminId } })).toBe(1);
  });

  it('自分への操作が混ざった更新は、他の項目も含めて丸ごと断る（部分的に書かない）', async () => {
    const res = await request(app)
      .put(`/api/users/${adminId}`)
      .send({ username: 'renamed', disabled: true });

    expect(res.status).toBe(409);
    expect((await db.user.findUnique({ where: { id: adminId } }))?.username).toBe('root');
  });

  // 最後の admin かどうかより先に自分のガードが効く（理由が「自分自身」になる）
  it('最後の admin が自分を無効化・降格しようとしても、理由は「自分自身」になる', async () => {
    await db.user.delete({ where: { id: admin2Id } });

    const disable = await request(app).put(`/api/users/${adminId}`).send({ disabled: true });
    expect(disable.status).toBe(409);
    expect(disable.body.error).toBe('自分自身は無効化できません');

    const demote = await request(app).put(`/api/users/${adminId}`).send({ role: 'user' });
    expect(demote.status).toBe(409);
    expect(demote.body.error).toBe('自分自身は降格できません');
  });

  it('他人（別の admin）の無効化・降格は従来どおり通る', async () => {
    const disable = await request(app).put(`/api/users/${admin2Id}`).send({ disabled: true });
    expect(disable.status).toBe(200);
    expect(disable.body.disabledAt).not.toBeNull();

    const demote = await request(app).put(`/api/users/${admin2Id}`).send({ role: 'user' });
    expect(demote.status).toBe(200);
    expect(demote.body.role).toBe('user');
  });

  it('自分のユーザー名の変更は通る', async () => {
    const res = await request(app).put(`/api/users/${adminId}`).send({ username: 'root2' });
    expect(res.status).toBe(200);
    expect(res.body.username).toBe('root2');
  });

  it('自分のパスワード変更は通る（自分のセッションは失効する）', async () => {
    await sessionFor(adminId);
    const res = await request(app).put(`/api/users/${adminId}`).send({ password: 'newpassword12' });

    expect(res.status).toBe(200);
    const saved = await db.user.findUnique({ where: { id: adminId } });
    expect(await verifyPassword('newpassword12', saved!.passwordHash)).toBe(true);
    expect(await db.session.count({ where: { userId: adminId } })).toBe(0);
  });

  it('自分の視聴制限の変更は通る', async () => {
    await db.maturityRating.upsert({
      where: { id: 'all' },
      create: { id: 'all', name: '全年齢' },
      update: {}
    });
    const res = await request(app)
      .put(`/api/users/${adminId}`)
      .send({ maturityAllows: ['all'], allowUnratedContent: true });
    expect(res.status).toBe(200);
    expect(res.body.maturityAllows).toEqual(['all']);
  });

  it('自分への disabled: false と role: "admin"（変化なし）は通る', async () => {
    const enable = await request(app).put(`/api/users/${adminId}`).send({ disabled: false });
    expect(enable.status).toBe(200);
    expect(enable.body.disabledAt).toBeNull();

    const keep = await request(app).put(`/api/users/${adminId}`).send({ role: 'admin' });
    expect(keep.status).toBe(200);
    expect(keep.body.role).toBe('admin');
  });

  // 判定は req.user.id だけを見る。API キー経由でも req.user はキーの持ち主（apiKeyAuth.ts）なので同じ扱いになる
  it('API キー経由（req.user がキーの持ち主）でも、持ち主自身の無効化・降格は 409', async () => {
    currentApiKey = { id: 'key1', scopes: [], via: 'header' };

    const disable = await request(app).put(`/api/users/${adminId}`).send({ disabled: true });
    expect(disable.status).toBe(409);
    const demote = await request(app).put(`/api/users/${adminId}`).send({ role: 'user' });
    expect(demote.status).toBe(409);
  });
});

describe('DELETE /api/users/:id', () => {
  it('ユーザーを削除する', async () => {
    const bob = await db.user.create({ data: { username: 'bob', passwordHash: 'x' } });
    const res = await request(app).delete(`/api/users/${bob.id}`);
    expect(res.status).toBe(200);
    expect(await db.user.findUnique({ where: { id: bob.id } })).toBeNull();
  });

  it('自分自身は削除できない（409）', async () => {
    const res = await request(app).delete(`/api/users/${adminId}`);
    expect(res.status).toBe(409);
  });

  it('最後の admin は削除できない（409）', async () => {
    // 自己削除ガードと区別するため、別の admin を操作者にする
    const other = await db.user.create({
      data: { username: 'admin2', passwordHash: 'x', role: 'admin' }
    });
    currentUser = { id: other.id, username: 'admin2', role: 'admin' };
    // admin2 自身も admin なので root を消しても admin は残る → 成功する
    expect((await request(app).delete(`/api/users/${adminId}`)).status).toBe(200);

    // ここで admin は admin2 のみ。root（削除済み）以外の一般ユーザーから消そうとする
    const bob = await db.user.create({ data: { username: 'bob', passwordHash: 'x' } });
    currentUser = { id: bob.id, username: 'bob', role: 'admin' };
    const res = await request(app).delete(`/api/users/${other.id}`);
    expect(res.status).toBe(409);
  });

  it('存在しない id は 404', async () => {
    const res = await request(app).delete('/api/users/nonexistent');
    expect(res.status).toBe(404);
  });

  it('非 admin は 403', async () => {
    const bob = await db.user.create({ data: { username: 'bob', passwordHash: 'x' } });
    currentUser = { id: bob.id, username: 'bob', role: 'user' };
    const res = await request(app).delete(`/api/users/${bob.id}`);
    expect(res.status).toBe(403);
  });
});

// ────────────────────────────────────────────
// 視聴制限（許可レーティング）の設定
// ────────────────────────────────────────────

describe('PUT /api/users/:id 視聴制限', () => {
  let bobId: string;

  beforeEach(async () => {
    await db.userMaturityAllow.deleteMany();
    for (const [id, name] of [
      ['all', '全年齢'],
      ['r18', 'R18']
    ]) {
      await db.maturityRating.upsert({ where: { id }, create: { id, name }, update: {} });
    }
    const bob = await db.user.create({ data: { username: 'bob', passwordHash: 'x' } });
    bobId = bob.id;
  });

  it('許可レーティングを設定できる', async () => {
    const res = await request(app)
      .put(`/api/users/${bobId}`)
      .send({ maturityAllows: ['all'] });
    expect(res.status).toBe(200);
    expect(res.body.maturityAllows).toEqual(['all']);

    const rows = await db.userMaturityAllow.findMany({ where: { userId: bobId } });
    expect(rows).toHaveLength(1);
  });

  it('丸ごと置き換わる（差分追加ではない）', async () => {
    await request(app)
      .put(`/api/users/${bobId}`)
      .send({ maturityAllows: ['all', 'r18'] });
    const res = await request(app)
      .put(`/api/users/${bobId}`)
      .send({ maturityAllows: ['all'] });

    expect(res.body.maturityAllows).toEqual(['all']);
    expect(await db.userMaturityAllow.count({ where: { userId: bobId } })).toBe(1);
  });

  // 行が0件 = 制限なし、という定義なので空配列で制限解除になる
  it('空配列を渡すと制限が解除される', async () => {
    await request(app)
      .put(`/api/users/${bobId}`)
      .send({ maturityAllows: ['all'] });
    const res = await request(app).put(`/api/users/${bobId}`).send({ maturityAllows: [] });

    expect(res.body.maturityAllows).toEqual([]);
    expect(await db.userMaturityAllow.count({ where: { userId: bobId } })).toBe(0);
  });

  it('省略した場合は既存の設定を変えない', async () => {
    await request(app)
      .put(`/api/users/${bobId}`)
      .send({ maturityAllows: ['all'] });
    const res = await request(app).put(`/api/users/${bobId}`).send({ username: 'bobby' });

    expect(res.body.maturityAllows).toEqual(['all']);
  });

  it('文字列配列でなければ 400', async () => {
    expect(
      (await request(app).put(`/api/users/${bobId}`).send({ maturityAllows: 'all' })).status
    ).toBe(400);
    expect(
      (
        await request(app)
          .put(`/api/users/${bobId}`)
          .send({ maturityAllows: [1] })
      ).status
    ).toBe(400);
  });

  it('allowUnratedContent を切り替えられる', async () => {
    const res = await request(app).put(`/api/users/${bobId}`).send({ allowUnratedContent: true });
    expect(res.status).toBe(200);
    expect(res.body.allowUnratedContent).toBe(true);
  });
});
