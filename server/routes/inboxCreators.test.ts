// @vitest-environment node
/**
 * クリエイター単位の取り込みの一覧（`GET /inbox/creators`）の結合テスト。
 * 束ね・並び・pending の規則は純関数のテスト（mergeCreatorInbox.test.ts）が持つ。
 * ここは「DB の 3 種の状態が 1 人に束なって応答に載る」ことと、対応の解決、スコープを見る。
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
import sharp from 'sharp';
import { saveProfileImage } from '../helpers/inbox/creatorProfiles/profileImageStore';
import type {
  CreatorConfirmResponse,
  CreatorInboxItem
} from '../helpers/inbox/creators/creatorInboxDtoTypes';

// platform / creator / collected* を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test212.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-creators-'));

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
const get = (from = app) => request(from).get('/api/inbox/creators');
const itemsOf = async (): Promise<CreatorInboxItem[]> => (await get()).body.items;

let platformId = 0;
let seq = 0;

function addPlan(externalId: string, over: Record<string, unknown> = {}) {
  seq += 1;
  return db.collectedPlan.create({
    data: {
      platformId,
      creatorExternalId: externalId,
      creatorName: `プラン名-${externalId}`,
      planExternalId: `p-${seq}`,
      name: `プラン${seq}`,
      fee: 500,
      currency: 'JPY',
      position: seq,
      lastSeenAt: new Date('2026-10-01T00:00:00Z'),
      ...over
    } as never
  });
}

function addPayment(externalId: string, over: Record<string, unknown> = {}) {
  seq += 1;
  return db.collectedPayment.create({
    data: {
      platformId,
      paymentId: `P-${seq}`,
      paidAt: new Date('2026-03-01T10:00:00+09:00'),
      paidDay: '2026-03-01',
      amount: 500,
      currency: 'JPY',
      payeeExternalId: externalId,
      payeeName: `決済名-${externalId}`,
      ...over
    } as never
  });
}

function addProfile(externalId: string, over: Record<string, unknown> = {}) {
  return db.collectedCreatorProfile.create({
    data: {
      platformId,
      creatorExternalId: externalId,
      name: `プロフィール名-${externalId}`,
      lastSeenAt: new Date('2026-10-02T00:00:00Z'),
      ...over
    } as never
  });
}

async function clean() {
  await db.collectedCreatorProfile.deleteMany();
  await db.collectedPlan.deleteMany();
  await db.collectedPayeeCreator.deleteMany();
  await db.collectedPayment.deleteMany();
  await db.subscriptionPlan.deleteMany();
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

describe('GET /api/inbox/creators', () => {
  it('何も届いていなければ空', async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [] });
  });

  it('決済だけ・プランだけ・プロフィールだけの人が、それぞれ該当の種類だけ持って出る', async () => {
    await addPayment('pay-only');
    await addPlan('plan-only');
    await addProfile('prof-only');
    const items = await itemsOf();
    const by = (id: string) => items.find((i) => i.externalId === id) as CreatorInboxItem;
    expect(items).toHaveLength(3);
    expect(by('pay-only')).toMatchObject({
      platform: 'テスト支援サイト',
      name: '決済名-pay-only',
      plans: null,
      profile: null
    });
    expect(by('pay-only').payments).toMatchObject({ pendingCount: 1, importedCount: 0 });
    expect(by('plan-only')).toMatchObject({
      name: 'プラン名-plan-only',
      payments: null,
      profile: null
    });
    expect(by('plan-only').plans).toMatchObject({ planCount: 1, unregisteredCount: 1 });
    expect(by('prof-only')).toMatchObject({
      name: 'プロフィール名-prof-only',
      payments: null,
      plans: null
    });
    expect(by('prof-only').profile).toMatchObject({ pending: true });
  });

  it('3 種そろった人は 1 行に束なり、名前はプロフィール、最終受信は最大', async () => {
    await addPayment('all');
    await addPlan('all');
    const profile = await addProfile('all');
    const items = await itemsOf();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      externalId: 'all',
      name: 'プロフィール名-all',
      lastReceivedAt: '2026-10-02T00:00:00.000Z'
    });
    expect(items[0].payments).not.toBeNull();
    expect(items[0].plans).not.toBeNull();
    expect(items[0].profile).toEqual({ id: profile.id, pending: true });
  });

  it('対応が決まらない人は creator / match とも null', async () => {
    await addPlan('x');
    const [item] = await itemsOf();
    expect(item).toMatchObject({ creator: null, match: null, creatorCandidates: [] });
  });

  it('名前が 1 人だけに一致すれば match=name（プロフィール名で引く）', async () => {
    const creator = await db.creator.create({ data: { name: 'プロフィール名-n' } });
    await addProfile('n');
    const [item] = await itemsOf();
    expect(item.match).toBe('name');
    expect(item.creator).toEqual({ id: creator.id, name: 'プロフィール名-n' });
    expect(item.creatorCandidates.map((c) => c.id)).toEqual([creator.id]);
    // 名前一致は覚えた対応ではないので、プロフィールは未反映のまま
    expect(item.profile?.pending).toBe(true);
  });

  describe('名前以外の手がかり', () => {
    const creatorNamed = (name: string, url?: string) =>
      db.creator.create({ data: { name, links: url ? { create: { url } } : undefined } });
    const viaOf = async () => {
      const [item] = await itemsOf();
      const { match, creatorCandidates } = item;
      return { match, candidates: creatorCandidates.map((c) => [c.id, c.via]) };
    };

    it('同じ先へのリンクがある人を候補に出す（それだけでは決めない）', async () => {
      const { id } = await creatorNamed('みずたま', 'https://x.com/mizutama');
      await addProfile('n', { links: JSON.stringify(['https://twitter.com/Mizutama']) });
      expect(await viaOf()).toEqual({ match: null, candidates: [[id, 'link']] });
    });

    it('大勢が持つリンクは手がかりにしない', async () => {
      for (const name of ['A', 'B', 'C', 'D']) await creatorNamed(name, 'https://example.com/ev');
      await addProfile('n', { links: JSON.stringify(['https://example.com/ev']) });
      expect(await viaOf()).toEqual({ match: null, candidates: [] });
    });

    it('片方のプロフィールだけがリンクしている人を、候補の先頭に出す', async () => {
      const other = await db.platform.create({ data: { name: '別サイト' } });
      const linked = await creatorNamed('みずたま');
      await db.collectedPayeeCreator.create({
        data: { platformId: other.id, payeeExternalId: '100', creatorId: linked.id }
      });
      const p = await addProfile('n');
      await db.collectedCreatorAccount.create({
        data: { profileId: p.id, platformName: '別サイト', externalId: '100', basis: 'link' }
      });
      expect(await viaOf()).toEqual({ match: null, candidates: [[linked.id, 'account']] });
      // 名前の一致が別の人を指しているあいだは、名前の一致でも決めない
      const named = await creatorNamed('プロフィール名-n');
      expect(await viaOf()).toEqual({
        match: null,
        candidates: [
          [linked.id, 'account'],
          [named.id, 'name']
        ]
      });
    });

    it('末尾の告知を除いて同じ人が 1 人なら、名前の一致として決める', async () => {
      const { id } = await creatorNamed('みずたま@C104 日曜西B-02b');
      await addProfile('n', { name: 'みずたま@C105 土曜東A-01a' });
      expect(await viaOf()).toEqual({ match: 'name', candidates: [[id, 'announcement']] });
    });

    it('「@」より前が同じだけなら、候補に出すだけにする', async () => {
      const { id } = await creatorNamed('みずたま@水玉工房');
      await addProfile('n', { name: 'みずたま' });
      expect(await viaOf()).toEqual({ match: null, candidates: [[id, 'at']] });
    });
  });

  it('覚えた対応があれば match=remembered。反映先が同じならプロフィールは処理済み、違えば未処理', async () => {
    const creator = await db.creator.create({ data: { name: '作家' } });
    const other = await db.creator.create({ data: { name: '別の作家' } });
    await db.collectedPayeeCreator.create({
      data: { platformId, payeeExternalId: 'done', creatorId: creator.id }
    });
    await db.collectedPayeeCreator.create({
      data: { platformId, payeeExternalId: 'moved', creatorId: creator.id }
    });
    await addProfile('done', { reflectedCreatorId: creator.id });
    await addProfile('moved', { reflectedCreatorId: other.id });
    const items = await itemsOf();
    const by = (id: string) => items.find((i) => i.externalId === id) as CreatorInboxItem;
    expect(by('done')).toMatchObject({ match: 'remembered', creator: { id: creator.id } });
    expect(by('done').profile?.pending).toBe(false);
    expect(by('moved').profile?.pending).toBe(true);
  });

  it('並びは 未処理あり → 最終受信が新しい順。処理済みの人は後ろ', async () => {
    const creator = await db.creator.create({ data: { name: '作家' } });
    await db.collectedPayeeCreator.create({
      data: { platformId, payeeExternalId: 'clean', creatorId: creator.id }
    });
    await addProfile('clean', {
      reflectedCreatorId: creator.id,
      lastSeenAt: new Date('2026-12-01T00:00:00Z')
    });
    await addProfile('old-open', { lastSeenAt: new Date('2026-01-01T00:00:00Z') });
    await addProfile('new-open', { lastSeenAt: new Date('2026-06-01T00:00:00Z') });
    const ids = (await itemsOf()).map((i) => i.externalId);
    expect(ids).toEqual(['new-open', 'old-open', 'clean']);
  });

  it('別プラットフォームの同じ ID は別人', async () => {
    const other = await db.platform.create({ data: { name: '別サイト' } });
    await addPlan('same');
    await addPlan('same', { platformId: other.id });
    expect(await itemsOf()).toHaveLength(2);
  });
});

describe('スコープ', () => {
  it('money:read のキーは 200、inbox:write だけのキーは 403', async () => {
    expect((await get(buildApp({ scopes: ['money:read'] }))).status).toBe(200);
    expect((await get(buildApp({ scopes: ['inbox:write'] }))).status).toBe(403);
  });

  it('admin 以外の Cookie セッションは 403', async () => {
    expect((await get(buildApp({ role: 'user' }))).status).toBe(403);
  });
});

describe('POST /api/inbox/creators/confirm', () => {
  let creatorId = 0;
  beforeEach(async () => {
    creatorId = (await db.creator.create({ data: { name: '作家A' } })).id;
  });
  const post = (body: unknown, from = app) =>
    request(from)
      .post('/api/inbox/creators/confirm')
      .send(body as object);
  const body = (over: Record<string, unknown> = {}) => ({
    platformId,
    externalId: 'site-1',
    creatorId,
    ...over
  });
  const mappings = () => db.collectedPayeeCreator.count();

  async function profileWithIcon(externalId = 'site-1', over: Record<string, unknown> = {}) {
    const png = await sharp({
      create: { width: 8, height: 8, channels: 3, background: { r: 9, g: 0, b: 0 } }
    })
      .png()
      .toBuffer();
    const saved = await saveProfileImage(dataDir, platformId, externalId, 'icon', {
      bytes: png,
      format: 'png'
    });
    return addProfile(externalId, {
      iconPath: saved.path,
      links: JSON.stringify(['https://example.com/a']),
      ...over
    });
  }

  it('created: 対応を覚え、待っていたプランが登録され、プロフィールが反映される', async () => {
    await addPlan('site-1', { name: '標準' });
    await addPlan('site-1', { name: '上位', fee: 900 });
    const p = await profileWithIcon();

    const res = await post(body());

    expect(res.status).toBe(200);
    const out = res.body as CreatorConfirmResponse;
    expect(out.outcome).toBe('created');
    expect(out.plans).toMatchObject({ created: 2, conflicts: [] });
    expect(out.profile).toEqual({ icon: 'written', cover: 'none', adult: 'none', linksAdded: 1 });
    expect(await mappings()).toBe(1);
    expect((await db.collectedPlan.findMany()).every((r) => r.planId !== null)).toBe(true);
    const creator = await db.creator.findUnique({
      where: { id: creatorId },
      include: { links: true }
    });
    expect(creator?.iconPath).toBeTruthy();
    expect(creator?.links.map((l) => l.url)).toEqual(['https://example.com/a']);
    expect(
      (await db.collectedCreatorProfile.findUniqueOrThrow({ where: { id: p.id } }))
        .reflectedCreatorId
    ).toBe(creatorId);
  });

  it('同じ人の別のサイトのアカウントにも、対応が付く', async () => {
    const p = await addProfile('site-1');
    await db.collectedCreatorAccount.create({
      data: {
        profileId: p.id,
        platformName: 'テスト支援サイト',
        externalId: 'site-9',
        basis: 'site'
      }
    });
    expect((await post(body())).status).toBe(200);
    expect(
      await db.collectedPayeeCreator.findMany({
        select: { payeeExternalId: true, creatorId: true },
        orderBy: { id: 'asc' }
      })
    ).toEqual([
      { payeeExternalId: 'site-1', creatorId },
      { payeeExternalId: 'site-9', creatorId }
    ]);
  });

  it('プロフィールしか無い人も確定できる（プランの件数は 0、profile あり）', async () => {
    await profileWithIcon();
    const res = await post(body());
    expect(res.status).toBe(200);
    expect(res.body.plans).toMatchObject({ created: 0, updated: 0, bound: 0 });
    expect(res.body.profile.icon).toBe('written');
  });

  it('プロフィールの成人向けが、未設定の Creator に入る（応答 profile.adult）', async () => {
    await profileWithIcon('site-1', { adult: true });
    const res = await post(body());
    expect(res.body.profile.adult).toBe('written');
    expect((await db.creator.findUniqueOrThrow({ where: { id: creatorId } })).adult).toBe(true);
  });

  it('プロフィールが無い人（決済だけ）は profile が null', async () => {
    await addPayment('site-1');
    const res = await post(body());
    expect(res.status).toBe(200);
    expect(res.body.profile).toBeNull();
    expect(await mappings()).toBe(1);
  });

  it('updated: 別のクリエイターへの付け替えでも反映する', async () => {
    const other = await db.creator.create({ data: { name: '別の作家' } });
    await db.collectedPayeeCreator.create({
      data: { platformId, payeeExternalId: 'site-1', creatorId: other.id }
    });
    await profileWithIcon();
    const res = await post(body());
    expect(res.body.outcome).toBe('updated');
    expect(res.body.profile.icon).toBe('written');
    expect(
      (await db.collectedPayeeCreator.findFirstOrThrow({ where: { payeeExternalId: 'site-1' } }))
        .creatorId
    ).toBe(creatorId);
  });

  it('unchanged: 対応が同じでも、反映が残っていた人が確定で反映される', async () => {
    await db.collectedPayeeCreator.create({
      data: { platformId, payeeExternalId: 'site-1', creatorId }
    });
    await addPlan('site-1', { name: '残っていた' });
    await profileWithIcon();
    // 反映前の状態（対応はあるが何も反映されていない）
    expect((await db.creator.findUniqueOrThrow({ where: { id: creatorId } })).iconPath).toBeNull();

    const res = await post(body());

    expect(res.body.outcome).toBe('unchanged');
    expect(res.body.plans.created).toBe(1);
    expect(res.body.profile).toMatchObject({ icon: 'written', linksAdded: 1 });
    expect(
      (await db.creator.findUniqueOrThrow({ where: { id: creatorId } })).iconPath
    ).toBeTruthy();
  });

  it('同じ対応で 2 回確定しても、2 回目は何も足さない（冪等）', async () => {
    await profileWithIcon();
    await post(body());
    const res = await post(body());
    expect(res.body.outcome).toBe('unchanged');
    expect(res.body.profile).toEqual({ icon: 'kept', cover: 'none', adult: 'none', linksAdded: 0 });
  });

  it('鍵に決済・プラン・プロフィールのどれも無ければ 404 で何も書かない', async () => {
    await addPlan('someone-else');
    const res = await post(body());
    expect(res.status).toBe(404);
    expect(await mappings()).toBe(0);
  });

  it('存在しない platform / creator は 404 で何も書かない', async () => {
    await addPlan('site-1');
    expect((await post(body({ platformId: 999999 }))).status).toBe(404);
    expect((await post(body({ creatorId: 999999 }))).status).toBe(404);
    expect(await mappings()).toBe(0);
    expect((await db.collectedPlan.findMany()).every((r) => r.planId === null)).toBe(true);
  });

  it('余分なキー・型違い・欠けは 400', async () => {
    await addPlan('site-1');
    expect((await post(body({ extra: 1 }))).status).toBe(400);
    expect((await post(body({ creatorId: '1' }))).status).toBe(400);
    expect((await post({ platformId, externalId: 'site-1' })).status).toBe(400);
    expect(await mappings()).toBe(0);
  });

  it('master:write のキーは 200、inbox:write・money:read だけのキーは 403、admin 以外は 403', async () => {
    await addPlan('site-1');
    expect((await post(body(), buildApp({ scopes: ['inbox:write'] }))).status).toBe(403);
    expect((await post(body(), buildApp({ scopes: ['money:read'] }))).status).toBe(403);
    expect((await post(body(), buildApp({ role: 'user' }))).status).toBe(403);
    expect(await mappings()).toBe(0);
    expect((await post(body(), buildApp({ scopes: ['master:write'] }))).status).toBe(200);
  });
});
