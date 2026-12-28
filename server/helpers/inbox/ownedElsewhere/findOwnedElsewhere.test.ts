// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb } from '../../../test/createTestApp';
import { resetTitleIndexCacheForTest } from '../../titleCarryover/titleIndexCache';
import { findOwnedElsewhere } from './findOwnedElsewhere';
import { resetOwnedCollectedIndexForTest } from './ownedCollectedIndex';
import type { OwnedElsewhereWork } from './ownedElsewhereSchema';

// content / collected / platform / publisher / creator を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test249.db');
let siteA: number;
let siteB: number;
let publisherId: number;
let creatorId: number;

const work = (p: Partial<OwnedElsewhereWork> = {}): OwnedElsewhereWork => ({
  platform: 'siteA',
  externalId: 'q',
  title: '魔女の旅',
  ...p
});

/** 別サイトで持っている作品（出版社・購入日つき）を作る */
async function owned(
  title: string,
  p: {
    publisher?: boolean;
    at?: string;
    parentContentId?: number;
    deletedAt?: Date;
    externalId?: string;
  } = {}
) {
  const c = await db.content.create({
    data: {
      title,
      contentTypeId: 'ct',
      platformId: siteB,
      parentContentId: p.parentContentId,
      deletedAt: p.deletedAt,
      externalId: p.externalId
    }
  });
  if (p.publisher !== false) {
    await db.contentPurchase.create({ data: { contentId: c.id, publisherId } });
  }
  if (p.at) {
    await db.priceRecord.create({
      data: { contentId: c.id, priceType: 'paid', price: 500, acquiredAt: new Date(p.at) }
    });
  }
  return c;
}

async function collected(
  externalId: string,
  title: string,
  p: { purchased?: boolean; publisher?: string; priceRecordId?: string; platformId?: number } = {}
) {
  return db.collectedMetadata.create({
    data: {
      platformId: p.platformId ?? siteA,
      externalId,
      url: 'https://example.com/x',
      moduleVersion: 1,
      collectedAt: new Date('2026-01-01T00:00:00Z'),
      title,
      payload: JSON.stringify({ title, publisher: p.publisher }),
      purchasedAt: p.purchased === false ? null : new Date('2026-02-03T00:00:00Z'),
      price: p.purchased === false ? null : 700,
      currency: p.purchased === false ? null : 'JPY',
      priceRecordId: p.priceRecordId
    }
  });
}

function keysOf(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((v) => keysOf(v, out));
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      out.add(k);
      keysOf(v, out);
    }
  }
  return out;
}

describe('findOwnedElsewhere', () => {
  beforeEach(async () => {
    resetTitleIndexCacheForTest();
    resetOwnedCollectedIndexForTest();
    await db.priceRecord.deleteMany();
    await db.collectedFileSet.deleteMany();
    await db.content.updateMany({ data: { fileSourceContentId: null } });
    await db.content.deleteMany();
    await db.collectedMetadata.deleteMany();
    await db.subscriptionPlan.deleteMany();
    await db.publisher.deleteMany();
    await db.creator.deleteMany();
    await db.platform.deleteMany();
    await db.contentType.upsert({
      where: { id: 'ct' },
      update: {},
      create: { id: 'ct', name: 'ct' }
    });
    siteA = (await db.platform.create({ data: { name: 'siteA' } })).id;
    siteB = (await db.platform.create({ data: { name: 'siteB' } })).id;
    publisherId = (await db.publisher.create({ data: { name: 'サークル' } })).id;
    creatorId = (await db.creator.create({ data: { name: '作者' } })).id;
  });

  it('作品も採録も無ければ self null・matches 空', async () => {
    expect(await findOwnedElsewhere(db, [work()])).toEqual([{ self: null, matches: [] }]);
  });

  it('同じ出版社の別サイトの作品は、【】付きでも match [publisher, title] で購入日が付く', async () => {
    const c = await owned('【50%OFF】魔女の旅', { at: '2026-03-01T00:00:00Z' });
    const [r] = await findOwnedElsewhere(db, [work({ publisher: 'サークル' })]);
    expect(r.matches).toEqual([
      {
        confidence: 'match',
        reasons: ['publisher', 'title'],
        content: { id: c.id, title: '【50%OFF】魔女の旅' },
        collectedId: null,
        owned: [{ platform: 'siteB', purchasedAt: '2026-03-01T00:00:00.000Z' }],
        thumbnailUrl: null
      }
    ]);
  });

  it('出版社が解決しなければ key 一致は candidate [title]', async () => {
    await owned('魔女の旅');
    const [r] = await findOwnedElsewhere(db, [work()]);
    expect(r.matches[0]).toMatchObject({ confidence: 'candidate', reasons: ['title'] });
  });

  it('vol.1 と vol.2 は出版社が同じでも出ない', async () => {
    await owned('作品 vol.2');
    const [r] = await findOwnedElsewhere(db, [
      work({ title: '作品 vol.1', publisher: 'サークル' })
    ]);
    expect(r.matches).toEqual([]);
  });

  it('定額支援の作品（作者が同じ・題名が似ている）は candidate [creator, similarTitle]', async () => {
    const c = await owned('魔女の旅路', { publisher: false });
    await db.contentSubscription.create({ data: { contentId: c.id, authorId: creatorId } });
    const [r] = await findOwnedElsewhere(db, [work({ primaryCreator: '作者' })]);
    expect(r.matches[0]).toMatchObject({
      confidence: 'candidate',
      reasons: ['creator', 'similarTitle']
    });
  });

  it('self が作品なら content は本体で、matches に入らない（鍵が子でも）', async () => {
    const parent = await db.content.create({ data: { title: '親', contentTypeId: 'ct' } });
    await db.content.create({
      data: {
        title: '子',
        contentTypeId: 'ct',
        platformId: siteA,
        externalId: 'q',
        parentContentId: parent.id
      }
    });
    const [r] = await findOwnedElsewhere(db, [work({ title: '親' })]);
    expect(r.self?.content).toEqual({ id: parent.id, title: '親' });
    expect(r.matches).toEqual([]);
  });

  it('self が購入のある採録だけなら content null・事実 1 件。購入の無い採録は self にならない', async () => {
    const k = await collected('q', '魔女の旅');
    const [r] = await findOwnedElsewhere(db, [work()]);
    expect(r.self).toEqual({
      content: null,
      collectedId: k.id,
      owned: [{ platform: 'siteA', purchasedAt: '2026-02-03T00:00:00.000Z' }],
      thumbnailUrl: null
    });
    await db.collectedMetadata.update({ where: { id: k.id }, data: { purchasedAt: null } });
    resetOwnedCollectedIndexForTest();
    expect((await findOwnedElsewhere(db, [work()]))[0].self).toBeNull();
  });

  it('self の採録を鍵の無い作品へ取り込んでいれば、その作品は巻数表記が違っても match [linked, …]', async () => {
    const target = await owned('全然違う題名 上', { publisher: false, at: '2026-03-01T00:00:00Z' });
    const pr = await db.priceRecord.create({
      data: { contentId: target.id, priceType: 'list', price: 500 }
    });
    const k = await collected('q', '魔女の旅 vol.1', { priceRecordId: pr.id });
    const [r] = await findOwnedElsewhere(db, [work({ title: '魔女の旅 vol.1' })]);
    expect(r.self?.content).toBeNull();
    expect(r.self?.collectedId).toBe(k.id);
    expect(r.self?.owned).toHaveLength(1);
    expect(r.matches).toHaveLength(1);
    expect(r.matches[0]).toMatchObject({ confidence: 'match', content: { id: target.id } });
    expect(r.matches[0].reasons[0]).toBe('linked');
  });

  it('購入のある採録が別サイトの作品に畳まれれば 1 件にまとまり、owned に両方のサイトが出る', async () => {
    const target = await owned('魔女の旅', { at: '2026-03-01T00:00:00Z' });
    const pr = await db.priceRecord.create({
      data: { contentId: target.id, priceType: 'list', price: 500 }
    });
    await collected('kk', '魔女の旅', { priceRecordId: pr.id, publisher: 'サークル' });
    const [r] = await findOwnedElsewhere(db, [work({ publisher: 'サークル' })]);
    expect(r.matches).toHaveLength(1);
    expect(r.matches[0].content?.id).toBe(target.id);
    expect(r.matches[0].owned.map((o) => o.platform).sort()).toEqual(['siteA', 'siteB']);
  });

  it('単独の採録は content null・collectedId あり・事実 1 件。購入の無い採録は出ない', async () => {
    const k = await collected('kk', '魔女の旅', { publisher: 'サークル' });
    await collected('nope', '魔女の旅', { publisher: 'サークル', purchased: false });
    const [r] = await findOwnedElsewhere(db, [work({ publisher: 'サークル' })]);
    expect(r.matches).toEqual([
      {
        confidence: 'match',
        reasons: ['publisher', 'title'],
        content: null,
        collectedId: k.id,
        owned: [{ platform: 'siteA', purchasedAt: '2026-02-03T00:00:00.000Z' }],
        thumbnailUrl: null
      }
    ]);
  });

  it('作品の行の絵は作品一覧と同じ絵（thumbnailPath のある作品だけ URL・無ければ null）', async () => {
    const withArt = await owned('魔女の旅');
    await db.content.update({ where: { id: withArt.id }, data: { thumbnailPath: 'x.webp' } });
    const bare = await owned('魔女の旅');
    const [r] = await findOwnedElsewhere(db, [work({ publisher: 'サークル' })]);
    const urlOf = new Map(r.matches.map((m) => [m.content?.id, m.thumbnailUrl]));
    expect(urlOf.get(withArt.id)).toBe(
      `/api/inbox/owned-elsewhere/contents/${withArt.id}/thumbnail`
    );
    expect(urlOf.get(bare.id)).toBeNull();
  });

  it('採録だけの行の絵は採録のサムネイル', async () => {
    const k = await collected('kk', '魔女の旅', { publisher: 'サークル' });
    await db.collectedMetadata.update({ where: { id: k.id }, data: { thumbnailPath: 'k.png' } });
    resetOwnedCollectedIndexForTest();
    const [r] = await findOwnedElsewhere(db, [work({ publisher: 'サークル' })]);
    expect(r.matches[0].thumbnailUrl).toBe(`/api/inbox/collected/${k.id}/thumbnail`);
  });

  it('self の絵: 作品があれば作品の絵（採録に絵があっても使わない）、採録だけなら採録の絵', async () => {
    const c = await db.content.create({
      data: {
        title: '魔女の旅',
        contentTypeId: 'ct',
        platformId: siteA,
        externalId: 'q',
        thumbnailPath: 'x.webp'
      }
    });
    const k = await collected('q', '魔女の旅');
    await db.collectedMetadata.update({ where: { id: k.id }, data: { thumbnailPath: 'k.png' } });
    resetOwnedCollectedIndexForTest();
    const [withContent] = await findOwnedElsewhere(db, [work()]);
    expect(withContent.self?.thumbnailUrl).toBe(
      `/api/inbox/owned-elsewhere/contents/${c.id}/thumbnail`
    );

    await db.content.delete({ where: { id: c.id } });
    resetOwnedCollectedIndexForTest();
    const [onlyCollected] = await findOwnedElsewhere(db, [work()]);
    expect(onlyCollected.self?.thumbnailUrl).toBe(`/api/inbox/collected/${k.id}/thumbnail`);
  });

  it('ゴミ箱の作品は matches にも self にも出ない', async () => {
    await owned('魔女の旅', { deletedAt: new Date() });
    await db.content.create({
      data: {
        title: '魔女の旅',
        contentTypeId: 'ct',
        platformId: siteA,
        externalId: 'q',
        deletedAt: new Date()
      }
    });
    expect(await findOwnedElsewhere(db, [work({ publisher: 'サークル' })])).toEqual([
      { self: null, matches: [] }
    ]);
  });

  it('一致が先に並び、10 件で切る', async () => {
    for (let i = 0; i < 12; i++) await owned('魔女の旅', { publisher: false });
    const best = await owned('【新作】魔女の旅');
    const [r] = await findOwnedElsewhere(db, [work({ publisher: 'サークル' })]);
    expect(r.matches).toHaveLength(10);
    expect(r.matches[0]).toMatchObject({ confidence: 'match', content: { id: best.id } });
  });

  it('複数の照会は入力と同順で、互いに混ざらない', async () => {
    const a = await owned('魔女の旅', { publisher: false });
    const b = await owned('狼の宿', { publisher: false });
    const res = await findOwnedElsewhere(db, [
      work({ externalId: 'q1', title: '狼の宿' }),
      work({ externalId: 'q2', title: '魔女の旅' })
    ]);
    expect(res.map((r) => r.matches.map((m) => m.content?.id))).toEqual([[b.id], [a.id]]);
  });

  it('応答に price / currency / amount のキーが無い', async () => {
    await owned('魔女の旅', { at: '2026-03-01T00:00:00Z' });
    await collected('kk', '魔女の旅', { publisher: 'サークル' });
    const res = await findOwnedElsewhere(db, [work({ publisher: 'サークル' })]);
    const keys = keysOf(res);
    for (const k of ['price', 'currency', 'amount']) expect(keys.has(k)).toBe(false);
  });
});
