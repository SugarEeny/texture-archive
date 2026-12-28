// @vitest-environment node
/**
 * ownedLinks.ts（self・採録の畳み込み・人が結んだ関係）と ownedFacts.ts（所持の事実）をまとめて検証する。
 * 同じ test248.db を使うので 1 ファイルにしてある（別ファイルに分けると並列で互いの行を消す）。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb } from '../../../test/createTestApp';
import { findSelves, foldCollected, traceLinks } from './ownedLinks';
import { collectOwned } from './ownedFacts';

// content / collected / platform を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test248.db');
let platformId: number;

async function content(
  title: string,
  p: {
    externalId?: string;
    platformId?: number | null;
    parentContentId?: number;
    deletedAt?: Date;
    fileSourceContentId?: number;
    articleCollectedId?: number;
  } = {}
) {
  return db.content.create({ data: { title, contentTypeId: 'ct', ...p } });
}
async function collected(
  externalId: string,
  p: { purchasedAt?: Date | null; timeKnown?: boolean; priceRecordId?: string } = {}
) {
  return db.collectedMetadata.create({
    data: {
      platformId,
      externalId,
      url: 'https://example.com/x',
      moduleVersion: 1,
      collectedAt: new Date('2026-01-01T00:00:00Z'),
      payload: '{}',
      purchasedAt: p.purchasedAt === undefined ? new Date('2026-02-03T04:05:06Z') : p.purchasedAt,
      purchasedTimeKnown: p.timeKnown ?? true,
      price: p.purchasedAt === null ? null : 700,
      currency: p.purchasedAt === null ? null : 'JPY',
      priceRecordId: p.priceRecordId
    }
  });
}
async function price(
  contentId: number,
  p: { type?: string; planId?: number; at?: string; timeKnown?: boolean } = {}
) {
  return db.priceRecord.create({
    data: {
      contentId,
      priceType: p.type ?? 'paid',
      price: 500,
      subscriptionPlanId: p.planId,
      acquiredAt: new Date(p.at ?? '2026-01-10T00:00:00Z'),
      acquiredTimeKnown: p.timeKnown ?? true
    }
  });
}
const key = (externalId: string, pid: number | null = platformId) => ({
  platformId: pid,
  externalId
});

describe('ownedLinks / ownedFacts', () => {
  beforeEach(async () => {
    await db.priceRecord.deleteMany();
    await db.collectedFileSet.deleteMany();
    // 貸し元は Restrict で消せないので、先に貸し借りを外す
    await db.content.updateMany({ data: { fileSourceContentId: null } });
    await db.content.deleteMany();
    await db.collectedMetadata.deleteMany();
    await db.subscriptionPlan.deleteMany();
    await db.creator.deleteMany();
    await db.platform.deleteMany();
    await db.contentType.upsert({
      where: { id: 'ct' },
      update: {},
      create: { id: 'ct', name: 'ct' }
    });
    platformId = (await db.platform.create({ data: { name: 'siteA' } })).id;
  });

  describe('findSelves', () => {
    it('何も無ければ両方 null・platform 不明も null', async () => {
      await content('作品', { externalId: 'x', platformId });
      const [none, noPlatform] = await findSelves(db, [key('zzz'), key('x', null)]);
      expect(none).toEqual({ contentRootId: null, collectedId: null });
      expect(noPlatform).toEqual({ contentRootId: null, collectedId: null });
    });

    it('作品だけ・購入のある採録だけ・購入の無い採録は self にならない', async () => {
      const c = await content('作品', { externalId: 'w', platformId });
      const k = await collected('k');
      await collected('nopurchase', { purchasedAt: null });
      const [w, ko, np] = await findSelves(db, [key('w'), key('k'), key('nopurchase')]);
      expect(w).toEqual({ contentRootId: c.id, collectedId: null });
      expect(ko).toEqual({ contentRootId: null, collectedId: k.id });
      expect(np).toEqual({ contentRootId: null, collectedId: null });
    });

    it('鍵が子にあれば self の作品は root。ゴミ箱は self にならない', async () => {
      const parent = await content('親');
      await content('子', { externalId: 'child', platformId, parentContentId: parent.id });
      await content('削除', { externalId: 'trash', platformId, deletedAt: new Date() });
      const trashedParent = await content('削除親', { deletedAt: new Date() });
      await content('子2', { externalId: 'c2', platformId, parentContentId: trashedParent.id });
      const [child, trash, orphan] = await findSelves(db, [key('child'), key('trash'), key('c2')]);
      expect(child.contentRootId).toBe(parent.id);
      expect(trash.contentRootId).toBeNull();
      expect(orphan.contentRootId).toBeNull();
    });
  });

  describe('foldCollected', () => {
    it('(a) 同じ鍵の作品', async () => {
      const c = await content('作品', { externalId: 'a', platformId });
      const k = await collected('a');
      expect((await foldCollected(db, [k.id])).get(k.id)).toBe(c.id);
    });
    it('(b) priceRecordId 経由・(c) articleContents・(d) fileSet', async () => {
      const bTarget = await content('b先');
      const pr = await price(bTarget.id);
      const kb = await collected('kb', { priceRecordId: pr.id });
      const kc = await collected('kc');
      const cTarget = await content('c先', { articleCollectedId: kc.id });
      const kd = await collected('kd');
      const dTarget = await content('d先');
      await db.collectedFileSet.create({
        data: {
          collectedId: kd.id,
          state: 'done',
          kind: 'images',
          manifest: '[]',
          fileCount: 0,
          totalBytes: 0n,
          collectedAt: new Date(),
          importedContentId: dTarget.id
        }
      });
      const m = await foldCollected(db, [kb.id, kc.id, kd.id]);
      expect(m.get(kb.id)).toBe(bTarget.id);
      expect(m.get(kc.id)).toBe(cTarget.id);
      expect(m.get(kd.id)).toBe(dTarget.id);
    });
    it('(a) が (b) に勝ち、子は親に畳み、ゴミ箱は畳まない', async () => {
      const a = await content('a先', { externalId: 'k1', platformId });
      const other = await content('b先');
      const pr = await price(other.id);
      const k1 = await collected('k1', { priceRecordId: pr.id });
      const trashed = await content('削除', { deletedAt: new Date() });
      const pr2 = await price(trashed.id);
      const k2 = await collected('k2', { priceRecordId: pr2.id });
      const parent = await content('親');
      const child = await content('子', { parentContentId: parent.id });
      const pr3 = await price(child.id);
      const k3 = await collected('k3', { priceRecordId: pr3.id });
      const m = await foldCollected(db, [k1.id, k2.id, k3.id]);
      expect(m.get(k1.id)).toBe(a.id);
      expect(m.has(k2.id)).toBe(false);
      expect(m.get(k3.id)).toBe(parent.id);
    });
  });

  describe('traceLinks', () => {
    it('self の採録を鍵の無い作品へ取り込んだ先は linked になり、self にはならない', async () => {
      const target = await content('取り込み先');
      const pr = await price(target.id);
      const k = await collected('k', { priceRecordId: pr.id });
      const selves = await findSelves(db, [key('k')]);
      expect(selves[0]).toEqual({ contentRootId: null, collectedId: k.id });
      const [linked] = await traceLinks(db, selves);
      expect([...linked]).toEqual([target.id]);
    });

    it('同じ鍵の作品に畳まれる採録は自分自身なので linked にならない', async () => {
      const c = await content('作品', { externalId: 'k', platformId });
      await collected('k');
      const [linked] = await traceLinks(db, await findSelves(db, [key('k')]));
      expect(linked.has(c.id)).toBe(false);
    });

    it('fileSource の貸し元・借り手は linked、バリアントは self 自身', async () => {
      const lender = await content('貸し元');
      const self = await content('self', {
        externalId: 'w',
        platformId,
        fileSourceContentId: lender.id
      });
      const variant = await content('子', { parentContentId: self.id });
      const borrower = await content('借り手', { fileSourceContentId: self.id });
      const [linked] = await traceLinks(db, await findSelves(db, [key('w')]));
      expect([...linked].sort()).toEqual([lender.id, borrower.id].sort());
      expect(linked.has(self.id) || linked.has(variant.id)).toBe(false);
    });
  });

  describe('collectOwned', () => {
    it('価格記録: paid だけ・subscriptionPlanId ありは出ない・新しい順', async () => {
      const author = await db.creator.create({ data: { name: '作者' } });
      const plan = await db.subscriptionPlan.create({
        data: { name: 'p', tier: 1, authorId: author.id }
      });
      const c = await content('作品', { platformId });
      await price(c.id, { at: '2026-01-01T00:00:00Z' });
      await price(c.id, { at: '2026-03-05', timeKnown: false });
      await price(c.id, { planId: plan.id, at: '2026-04-01T00:00:00Z' });
      await price(c.id, { type: 'list', at: '2026-05-01T00:00:00Z' });
      const { roots } = await collectOwned(db, [c.id], []);
      expect(roots.get(c.id)).toEqual({
        title: '作品',
        thumbnailUrl: null,
        owned: [
          { platform: 'siteA', purchasedAt: '2026-03-05' },
          { platform: 'siteA', purchasedAt: '2026-01-01T00:00:00.000Z' }
        ]
      });
    });

    it('採録の priceRecordId が指す価格記録とは重複せず採録を残す。時刻不明は日付', async () => {
      const c = await content('作品', { platformId: null });
      const pr = await price(c.id);
      await collected('k', { priceRecordId: pr.id, timeKnown: false });
      const { roots } = await collectOwned(db, [c.id], []);
      expect(roots.get(c.id)?.owned).toEqual([{ platform: 'siteA', purchasedAt: '2026-02-03' }]);
    });

    it('事実の無い作品は purchasedAt null の 1 件', async () => {
      const c = await content('作品', { platformId });
      const { roots } = await collectOwned(db, [c.id], []);
      expect(roots.get(c.id)?.owned).toEqual([{ platform: 'siteA', purchasedAt: null }]);
    });

    it('子の価格記録も root の事実になる', async () => {
      const parent = await content('親', { platformId });
      const child = await content('子', { parentContentId: parent.id, platformId });
      await price(child.id, { at: '2026-06-01T00:00:00Z' });
      const { roots } = await collectOwned(db, [parent.id], []);
      expect(roots.get(parent.id)?.owned).toHaveLength(1);
    });

    it('単独の採録は購入 1 件。値に price / currency のキーが無い', async () => {
      const k = await collected('k');
      const c = await content('作品', { platformId });
      await price(c.id);
      const { roots, lone } = await collectOwned(db, [c.id], [k.id]);
      expect(lone.get(k.id)).toEqual({
        fact: { platform: 'siteA', purchasedAt: '2026-02-03T04:05:06.000Z' },
        thumbnailUrl: null
      });
      const json = JSON.stringify([...roots.values(), ...lone.values()]);
      expect(json).not.toMatch(/price|currency/);
    });
  });
});
