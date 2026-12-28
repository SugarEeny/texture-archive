// @vitest-environment node
/**
 * 届いたクリエイターのプロフィールの比較（`GET /inbox/creator-profiles/:id`）と
 * 画像の配信（`/icon` `/cover`）の結合テスト。状態の規則そのものは profileComparison.test.ts が持つ。
 * ここは「対応（creatorId）の有無で状態が変わる」ことと、404 / 400、配信の安全策、スコープを見る。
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
import type { CreatorProfileDetailResponse } from '../helpers/inbox/creators/creatorInboxDtoTypes';

// platform / creator / collectedCreatorProfile を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test213.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-profile-detail-'));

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

const ICON_REL = '.inbox/creator-profiles/k1/icon-aaaaaaaaaaaa.png';
const HASH = 'aaaaaaaaaaaa' + 'b'.repeat(52);
const BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

let platformId = 0;

function writeImage(rel: string) {
  const abs = path.join(dataDir, ...rel.split('/'));
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, BYTES);
}

function addProfile(over: Record<string, unknown> = {}) {
  return db.collectedCreatorProfile.create({
    data: {
      platformId,
      creatorExternalId: 'site-1',
      name: 'ねこ',
      lastSeenAt: new Date('2026-10-02T00:00:00Z'),
      ...over
    } as never
  });
}

const detail = (id: number | string, query = '', from = app) =>
  request(from).get(`/api/inbox/creator-profiles/${id}${query}`);

async function clean() {
  await db.collectedCreatorProfile.deleteMany();
  await db.creator.deleteMany();
  await db.platform.deleteMany();
}

beforeEach(async () => {
  await clean();
  platformId = (await db.platform.create({ data: { name: 'テスト支援サイト' } })).id;
});

afterAll(async () => {
  await clean();
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const stateOf = (body: CreatorProfileDetailResponse, field: string) =>
  body.rows.find((r) => r.field === field)?.state;

describe('GET /api/inbox/creator-profiles/:id', () => {
  it('届いた値を返し、creatorId が無ければ master は null で画像・リンクは afterMapping', async () => {
    const p = await addProfile({
      userId: 'u1',
      description: '紹介',
      links: JSON.stringify(['https://example.com/a']),
      category: 'イラスト',
      adult: true,
      iconPath: ICON_REL
    });
    const res = await detail(p.id);
    expect(res.status).toBe(200);
    const body = res.body as CreatorProfileDetailResponse;
    expect(body.master).toBeNull();
    expect(body.profile).toMatchObject({
      id: p.id,
      platformId,
      platform: 'テスト支援サイト',
      externalId: 'site-1',
      name: 'ねこ',
      userId: 'u1',
      description: '紹介',
      links: ['https://example.com/a'],
      category: 'イラスト',
      adult: true,
      iconUrl: `/api/inbox/creator-profiles/${p.id}/icon?v=icon-aaaaaaaaaaaa.png`,
      coverUrl: null
    });
    expect(stateOf(body, 'icon')).toBe('afterMapping');
    expect(stateOf(body, 'links')).toBe('afterMapping');
    expect(body.rows.map((r) => r.field)).toHaveLength(8);
  });

  it('creatorId があればマスタを返し、空なら willReflect / willAdd', async () => {
    const creator = await db.creator.create({ data: { name: 'ねこ' } });
    const p = await addProfile({
      links: JSON.stringify(['https://example.com/a']),
      iconPath: ICON_REL
    });
    const body = (await detail(p.id, `?creatorId=${creator.id}`))
      .body as CreatorProfileDetailResponse;
    expect(body.master).toEqual({
      id: creator.id,
      name: 'ねこ',
      links: [],
      iconPath: null,
      coverPath: null,
      adult: null
    });
    expect(stateOf(body, 'icon')).toBe('willReflect');
    expect(body.rows.find((r) => r.field === 'links')).toEqual({
      field: 'links',
      state: 'willAdd',
      addCount: 1
    });
    expect(stateOf(body, 'name')).toBe('same');
  });

  it('マスタに値があれば masterHasValue、覚えたハッシュと一致なら same', async () => {
    const creator = await db.creator.create({
      data: {
        name: 'ねこ',
        iconPath: 'creator-icons/x.png',
        links: { create: [{ url: 'https://example.com/a', sortOrder: 0 }] }
      }
    });
    const p = await addProfile({
      iconPath: ICON_REL,
      links: JSON.stringify(['https://example.com/a'])
    });
    const first = (await detail(p.id, `?creatorId=${creator.id}`))
      .body as CreatorProfileDetailResponse;
    expect(stateOf(first, 'icon')).toBe('masterHasValue');
    expect(stateOf(first, 'links')).toBe('same');
    expect(first.master?.links).toEqual(['https://example.com/a']);
    expect(first.master?.iconPath).toBe('creator-icons/x.png');

    await db.collectedCreatorProfile.update({
      where: { id: p.id },
      data: { reflectedCreatorId: creator.id, reflectedIconHash: HASH }
    });
    const second = (await detail(p.id, `?creatorId=${creator.id}`))
      .body as CreatorProfileDetailResponse;
    expect(stateOf(second, 'icon')).toBe('same');
  });

  it('成人向けの行: 対応なしは afterMapping、マスタ未設定は willReflect、同じは same、違えば masterHasValue、届かなければ notReflected', async () => {
    const adultState = async (received: boolean | null, master: boolean | null | 'none') => {
      // (platformId, creatorExternalId) が一意なので、呼ぶたびに別の鍵にする
      const p = await addProfile({ adult: received, creatorExternalId: `adult-${Math.random()}` });
      if (master === 'none') {
        return stateOf((await detail(p.id)).body as CreatorProfileDetailResponse, 'adult');
      }
      const creator = await db.creator.create({
        data: { name: `作者-${Math.random()}`, adult: master }
      });
      const body = (await detail(p.id, `?creatorId=${creator.id}`))
        .body as CreatorProfileDetailResponse;
      expect(body.master?.adult).toBe(master);
      return stateOf(body, 'adult');
    };
    expect(await adultState(true, 'none')).toBe('afterMapping');
    expect(await adultState(true, null)).toBe('willReflect');
    expect(await adultState(false, null)).toBe('willReflect');
    expect(await adultState(true, true)).toBe('same');
    expect(await adultState(true, false)).toBe('masterHasValue');
    expect(await adultState(null, false)).toBe('notReflected');
    expect(await adultState(null, 'none')).toBe('notReflected');
  });

  it('壊れた links / reflectedLinks は空として扱って落ちない', async () => {
    const creator = await db.creator.create({ data: { name: 'ねこ' } });
    const p = await addProfile({ links: '{broken', reflectedLinks: 'nope' });
    const res = await detail(p.id, `?creatorId=${creator.id}`);
    expect(res.status).toBe(200);
    expect(res.body.profile.links).toEqual([]);
  });

  it('存在しない id は 404、数値でない id も 404', async () => {
    expect((await detail(99999)).status).toBe(404);
    expect((await detail('abc')).status).toBe(404);
  });

  it('creatorId が数値でなければ 400、存在しなければ 404', async () => {
    const p = await addProfile();
    expect((await detail(p.id, '?creatorId=abc')).status).toBe(400);
    expect((await detail(p.id, '?creatorId=99999')).status).toBe(404);
  });
});

describe('GET /api/inbox/creator-profiles/:id/(icon|cover)', () => {
  it('受け皿の画像を Content-Type 固定・nosniff で配る', async () => {
    writeImage(ICON_REL);
    const p = await addProfile({ iconPath: ICON_REL });
    const res = await request(app)
      .get(`/api/inbox/creator-profiles/${p.id}/icon`)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.compare(res.body as Buffer, BYTES)).toBe(0);
  });

  it('cover は coverPath を配る', async () => {
    const rel = '.inbox/creator-profiles/k1/cover-cccccccccccc.webp';
    writeImage(rel);
    const p = await addProfile({ coverPath: rel });
    const res = await request(app).get(`/api/inbox/creator-profiles/${p.id}/cover`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/webp');
  });

  it('受け皿の外を指すパスは 400', async () => {
    const outside = await addProfile({ iconPath: '.inbox/plans/x/icon-aaaaaaaaaaaa.png' });
    expect((await request(app).get(`/api/inbox/creator-profiles/${outside.id}/icon`)).status).toBe(
      400
    );
    const up = await addProfile({
      creatorExternalId: 'site-2',
      iconPath: '.inbox/creator-profiles/../../secret.png'
    });
    expect((await request(app).get(`/api/inbox/creator-profiles/${up.id}/icon`)).status).toBe(400);
  });

  it('画像が無い・ファイルが無い・行が無いは 404', async () => {
    const none = await addProfile();
    expect((await request(app).get(`/api/inbox/creator-profiles/${none.id}/icon`)).status).toBe(
      404
    );
    const missing = await addProfile({
      creatorExternalId: 'site-3',
      iconPath: '.inbox/creator-profiles/k9/icon-dddddddddddd.png'
    });
    expect((await request(app).get(`/api/inbox/creator-profiles/${missing.id}/icon`)).status).toBe(
      404
    );
    expect((await request(app).get('/api/inbox/creator-profiles/99999/icon')).status).toBe(404);
  });
});

describe('スコープ', () => {
  it('inbox:read のキーは詳細・画像とも読め、money:read だけのキーは 403', async () => {
    writeImage(ICON_REL);
    const p = await addProfile({ iconPath: ICON_REL });
    const reader = buildApp({ scopes: ['inbox:read'] });
    expect((await detail(p.id, '', reader)).status).toBe(200);
    expect((await request(reader).get(`/api/inbox/creator-profiles/${p.id}/icon`)).status).toBe(
      200
    );
    const other = buildApp({ scopes: ['money:read'] });
    expect((await detail(p.id, '', other)).status).toBe(403);
  });

  it('admin 以外の Cookie セッションは 403', async () => {
    const p = await addProfile();
    expect((await detail(p.id, '', buildApp({ role: 'user' }))).status).toBe(403);
  });
});
