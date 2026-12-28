// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import { createDb } from '../../helpers/prismaClient';
import { errorHandler } from '../../middleware/errorHandler';
import { createStatsSessionRouter } from './session';
import { stubAuth, ensureTestUser, TEST_USER_ID } from '../../test/stubAuth';

const testDbPath = path.resolve(__dirname, '../../../prisma/test58.db');
const db = createDb(`file:${testDbPath}`);

const OTHER_USER_ID = 'other-user-fixture';

function buildApp(auth: express.RequestHandler): express.Express {
  const app = express();
  app.use(express.json());
  app.use(auth);
  app.use('/api', createStatsSessionRouter(db));
  app.use(errorHandler);
  return app;
}

let app: express.Express;

async function setupContent(
  over: { deletedAt?: Date; maturityRatingId?: string; parentContentId?: number } = {}
): Promise<number> {
  const c = await db.content.create({
    data: { title: 'セッションテスト作品', contentTypeId: 'manga', ...over }
  });
  return c.id;
}

const clean = async () => {
  await db.viewSession.deleteMany();
  await db.content.deleteMany();
};

beforeEach(async () => {
  await clean();
  await ensureTestUser(db);
  await ensureTestUser(db, OTHER_USER_ID);
  await db.contentType.upsert({
    where: { id: 'manga' },
    update: {},
    create: { id: 'manga', name: '漫画' }
  });
  await db.maturityRating.upsert({
    where: { id: 'r18' },
    update: {},
    create: { id: 'r18', name: 'R18' }
  });
  app = buildApp(stubAuth({ role: 'user' }));
});
afterEach(clean);
afterAll(async () => {
  await db.$disconnect();
});

describe('POST /api/stats/session', () => {
  it('セッションを作り、作品のスナップショットを持たせる', async () => {
    const contentId = await setupContent({ maturityRatingId: 'r18' });

    const res = await request(app)
      .post('/api/stats/session')
      .send({ contentId, unitKind: 'page' })
      .expect(201);

    expect(res.body.sessionId).toBeTypeOf('number');
    const row = await db.viewSession.findUniqueOrThrow({ where: { id: res.body.sessionId } });
    // 作品を物理削除しても統計が読めるよう、表示と視聴制限判定に要る値を退避しておく
    expect(row.contentTypeId).toBe('manga');
    expect(row.titleSnapshot).toBe('セッションテスト作品');
    expect(row.maturityRatingSnapshot).toBe('r18');
    expect(row.userId).toBe(TEST_USER_ID);
    expect(row.activeMs).toBe(0);
  });

  it('バリアントを開いても rootContentId は親になる', async () => {
    // 一覧・作品数は parentContentId: null で本体しか数えないため、
    // 子 id のまま積むとランキングに同じタイトルが2行並ぶ
    const parentId = await setupContent();
    const childId = await setupContent({ parentContentId: parentId });

    const res = await request(app)
      .post('/api/stats/session')
      .send({ contentId: childId, unitKind: 'page' })
      .expect(201);

    const row = await db.viewSession.findUniqueOrThrow({ where: { id: res.body.sessionId } });
    expect(row.contentId).toBe(childId);
    expect(row.rootContentId).toBe(parentId);
  });

  it('直近に開いた同じ作品・同じファイルなら既存セッションを返す', async () => {
    // StrictMode の二重マウントで POST が2回飛ぶ。開発サーバ常用なので水増しが本番データに残る
    const contentId = await setupContent();

    const first = await request(app)
      .post('/api/stats/session')
      .send({ contentId, unitKind: 'page' })
      .expect(201);
    const second = await request(app)
      .post('/api/stats/session')
      .send({ contentId, unitKind: 'page' })
      .expect(201);

    expect(second.body.sessionId).toBe(first.body.sessionId);
    expect(await db.viewSession.count()).toBe(1);
  });

  it('ファイルが違えば別セッションになる', async () => {
    const contentId = await setupContent();
    const a = await request(app)
      .post('/api/stats/session')
      .send({ contentId, unitKind: 'ms', fileIndex: 0 })
      .expect(201);
    const b = await request(app)
      .post('/api/stats/session')
      .send({ contentId, unitKind: 'ms', fileIndex: 1 })
      .expect(201);

    expect(b.body.sessionId).not.toBe(a.body.sessionId);
  });

  it('accessedAt を更新する', async () => {
    const contentId = await setupContent();
    await request(app).post('/api/stats/session').send({ contentId, unitKind: 'page' }).expect(201);

    const rows = await db.$queryRaw<{ aa: string | null }[]>`
      SELECT CAST(accessed_at AS TEXT) AS aa FROM contents WHERE id = ${contentId}`;
    expect(rows[0].aa).not.toBeNull();
  });

  it('存在しない作品は 404', async () => {
    await request(app)
      .post('/api/stats/session')
      .send({ contentId: 999_999, unitKind: 'page' })
      .expect(404);
  });

  it('削除済みの作品は 404', async () => {
    const contentId = await setupContent({ deletedAt: new Date() });
    await request(app).post('/api/stats/session').send({ contentId, unitKind: 'page' }).expect(404);
  });

  it('視聴制限で見えない作品は 403 ではなく 404（存在を漏らさない）', async () => {
    const contentId = await setupContent({ maturityRatingId: 'r18' });
    const restricted = buildApp(
      stubAuth({ role: 'user', allowedMaturityIds: [], allowUnrated: false })
    );

    await request(restricted)
      .post('/api/stats/session')
      .send({ contentId, unitKind: 'page' })
      .expect(404);
    expect(await db.viewSession.count()).toBe(0);
  });

  it('unitKind が不正なら 400', async () => {
    const contentId = await setupContent();
    await request(app)
      .post('/api/stats/session')
      .send({ contentId, unitKind: 'bogus' })
      .expect(400);
  });

  it('contentId が無ければ 400', async () => {
    await request(app).post('/api/stats/session').send({ unitKind: 'page' }).expect(400);
  });
});

describe('PATCH /api/stats/session/:id', () => {
  async function startSession(unitKind = 'page'): Promise<number> {
    const contentId = await setupContent();
    const res = await request(app).post('/api/stats/session').send({ contentId, unitKind });
    return res.body.sessionId as number;
  }

  it('滞在時間と消費量を加算する', async () => {
    const id = await startSession();

    await request(app)
      .patch(`/api/stats/session/${id}`)
      .send({ activeMsDelta: 30_000, unitDeltas: [2, 3, 1, 0, 0], endPos: 6 })
      .expect(204);

    const row = await db.viewSession.findUniqueOrThrow({ where: { id } });
    expect(row.activeMs).toBe(30_000);
    expect([row.unitB0, row.unitB1, row.unitB2, row.unitB3, row.unitB4]).toEqual([2, 3, 1, 0, 0]);
    expect(row.endPos).toBe(6);
  });

  it('ハートビートごとに累積する（上書きではない）', async () => {
    const id = await startSession();

    await request(app)
      .patch(`/api/stats/session/${id}`)
      .send({ activeMsDelta: 30_000, unitDeltas: [1, 0, 0, 0, 0] })
      .expect(204);
    await request(app)
      .patch(`/api/stats/session/${id}`)
      .send({ activeMsDelta: 30_000, unitDeltas: [0, 2, 0, 0, 0] })
      .expect(204);

    const row = await db.viewSession.findUniqueOrThrow({ where: { id } });
    expect(row.activeMs).toBe(60_000);
    expect([row.unitB0, row.unitB1]).toEqual([1, 2]);
  });

  it('動画は contentMs を別に積む', async () => {
    // 2倍速で30分見たら activeMs は15分・contentMs は30分。UI で切り替えて見せる
    const id = await startSession('ms');

    await request(app)
      .patch(`/api/stats/session/${id}`)
      .send({ activeMsDelta: 10_000, contentMsDelta: 20_000 })
      .expect(204);

    const row = await db.viewSession.findUniqueOrThrow({ where: { id } });
    expect(row.activeMs).toBe(10_000);
    expect(row.contentMs).toBe(20_000);
  });

  it('final を送っても壊れない（endedAt が進む）', async () => {
    const id = await startSession();
    const before = await db.viewSession.findUniqueOrThrow({ where: { id } });

    await request(app)
      .patch(`/api/stats/session/${id}`)
      .send({ activeMsDelta: 5_000, final: true })
      .expect(204);

    const after = await db.viewSession.findUniqueOrThrow({ where: { id } });
    expect(after.endedAt.getTime()).toBeGreaterThanOrEqual(before.endedAt.getTime());
  });

  it('他人のセッションは更新できない（404）', async () => {
    const id = await startSession();
    const intruder = buildApp(stubAuth({ id: OTHER_USER_ID, role: 'user' }));

    await request(intruder)
      .patch(`/api/stats/session/${id}`)
      .send({ activeMsDelta: 30_000 })
      .expect(404);

    const row = await db.viewSession.findUniqueOrThrow({ where: { id } });
    expect(row.activeMs).toBe(0);
  });

  it('存在しないセッションは 404', async () => {
    await request(app).patch('/api/stats/session/999999').send({ activeMsDelta: 1 }).expect(404);
  });

  it('負の delta は 400（巻き戻し・改竄を通さない）', async () => {
    const id = await startSession();
    await request(app).patch(`/api/stats/session/${id}`).send({ activeMsDelta: -1 }).expect(400);
    await request(app)
      .patch(`/api/stats/session/${id}`)
      .send({ unitDeltas: [0, -5, 0, 0, 0] })
      .expect(400);
  });

  it('unitDeltas の要素数が違えば 400', async () => {
    const id = await startSession();
    await request(app)
      .patch(`/api/stats/session/${id}`)
      .send({ unitDeltas: [1, 2] })
      .expect(400);
  });

  it('1回のハートビートで積める滞在時間には上限がある', async () => {
    // クライアントが壊れた値を送っても「1日36時間閲覧」が生まれないようにする
    const id = await startSession();
    await request(app)
      .patch(`/api/stats/session/${id}`)
      .send({ activeMsDelta: 24 * 60 * 60 * 1000 })
      .expect(400);
  });
});
