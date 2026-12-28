// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createTestDb } from '../../test/createTestApp';
import { stubAuth } from '../../test/stubAuth';
import { errorHandler } from '../../middleware/errorHandler';
import { createContentsFilterRedirectsRouter } from './filterRedirects';

/** 統合で消えたタグ・プラットフォームの統合先。**専用 test229.db**（redirect 表を deleteMany するため） */
const db = createTestDb('test229.db');

function buildApp(authed = true) {
  const app = express();
  if (authed) app.use(stubAuth({ role: 'user' }));
  app.use('/api', createContentsFilterRedirectsRouter(db));
  app.use(errorHandler);
  return app;
}
const app = buildApp();

const mkTag = (title: string) => db.tag.create({ data: { title } });
const mkPlatform = (name: string) => db.platform.create({ data: { name } });

beforeEach(async () => {
  await db.tagRedirect.deleteMany();
  await db.platformRedirect.deleteMany();
  await db.contentTagAssignment.deleteMany();
  await db.tag.deleteMany();
  await db.platform.deleteMany();
});

afterAll(async () => {
  await db.$disconnect();
});

describe('GET /api/contents/filter-redirects', () => {
  it('タグの統合先を返す（1→1）', async () => {
    const to = await mkTag('新');
    await db.tagRedirect.create({ data: { fromTagId: 9001, fromTitle: '旧', toTagId: to.id } });

    const res = await request(app).get('/api/contents/filter-redirects?tag=9001');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      tags: [{ fromId: 9001, fromTitle: '旧', to: [{ id: to.id, title: '新' }] }],
      platforms: []
    });
  });

  it('分割された旧タグは to を title 順で全て返す', async () => {
    const b = await mkTag('いろは');
    const a = await mkTag('あいう');
    await db.tagRedirect.createMany({
      data: [
        { fromTagId: 9002, fromTitle: '旧', toTagId: b.id },
        { fromTagId: 9002, fromTitle: '旧', toTagId: a.id }
      ]
    });

    const res = await request(app).get('/api/contents/filter-redirects?tag=9002');

    expect(res.body.tags).toHaveLength(1);
    expect(res.body.tags[0].to.map((t: { title: string }) => t.title)).toEqual([
      'あいう',
      'いろは'
    ]);
  });

  it('プラットフォームの統合先を返す', async () => {
    const to = await mkPlatform('新PF');
    await db.platformRedirect.create({
      data: { fromPlatformId: 9003, fromName: '旧PF', toPlatformId: to.id }
    });

    const res = await request(app).get('/api/contents/filter-redirects?pid=9003');

    expect(res.body).toEqual({
      tags: [],
      platforms: [{ fromId: 9003, fromName: '旧PF', to: { id: to.id, name: '新PF' } }]
    });
  });

  it('記録の無い id は返さない', async () => {
    const to = await mkTag('新');
    await db.tagRedirect.create({ data: { fromTagId: 9001, fromTitle: '旧', toTagId: to.id } });

    const res = await request(app).get('/api/contents/filter-redirects?tag=9001,9999&pid=8888');

    expect(res.body.tags.map((t: { fromId: number }) => t.fromId)).toEqual([9001]);
    expect(res.body.platforms).toEqual([]);
  });

  it('tag も pid も無ければ空配列', async () => {
    const res = await request(app).get('/api/contents/filter-redirects');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ tags: [], platforms: [] });
  });

  it('数字以外が混ざっても 400 にせず無視する', async () => {
    const to = await mkTag('新');
    await db.tagRedirect.create({ data: { fromTagId: 9001, fromTitle: '旧', toTagId: to.id } });

    const res = await request(app).get('/api/contents/filter-redirects?tag=abc,9001,,x&pid=zz');

    expect(res.status).toBe(200);
    expect(res.body.tags.map((t: { fromId: number }) => t.fromId)).toEqual([9001]);
    expect(res.body.platforms).toEqual([]);
  });

  it('未ログインは 401', async () => {
    const res = await request(buildApp(false)).get('/api/contents/filter-redirects?tag=1');

    expect(res.status).toBe(401);
  });
});
