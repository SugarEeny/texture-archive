// @vitest-environment node
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { createTestDb } from '../../../test/createTestApp';
import { relatedContents } from './relatedContents';

// content / publisher / creator を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test246.db');

async function makeContent(
  title: string,
  extra: { deletedAt?: Date; parentContentId?: number } = {}
) {
  return db.content.create({ data: { title, contentTypeId: 'ct', ...extra } });
}

describe('relatedContents', () => {
  let pub: number;
  let cre: number;
  beforeEach(async () => {
    await db.content.deleteMany();
    await db.publisher.deleteMany();
    await db.creator.deleteMany();
    await db.contentType.upsert({
      where: { id: 'ct' },
      update: {},
      create: { id: 'ct', name: 'ct' }
    });
    await db.creatorType.upsert({
      where: { id: 'ctype' },
      update: {},
      create: { id: 'ctype', name: 'ctype' }
    });
    pub = (await db.publisher.create({ data: { name: 'サークル' } })).id;
    cre = (await db.creator.create({ data: { name: '作者' } })).id;
  });
  afterEach(() => vi.restoreAllMocks());

  it('出版社（ContentPurchase）で当たる', async () => {
    const c = await makeContent('A');
    await db.contentPurchase.create({ data: { contentId: c.id, publisherId: pub } });
    const r = await relatedContents(db, new Set([pub]), new Set());
    expect(r.byPublisher.get(pub)).toEqual([{ id: c.id, title: 'A', parentContentId: null }]);
  });

  it('作者は 3 経路（担当・定額支援・SNS）すべてで当たる', async () => {
    const a = await makeContent('assign');
    const s = await makeContent('sub');
    const m = await makeContent('sns');
    await db.contentCreatorAssignment.create({
      data: { contentId: a.id, creatorId: cre, creatorTypeId: 'ctype' }
    });
    await db.contentSubscription.create({ data: { contentId: s.id, authorId: cre } });
    await db.contentSocialMedia.create({ data: { contentId: m.id, authorId: cre } });
    const r = await relatedContents(db, new Set(), new Set([cre]));
    expect(
      r.byCreator
        .get(cre)
        ?.map((h) => h.id)
        .sort()
    ).toEqual([a.id, s.id, m.id].sort());
  });

  it('購入の作者（ContentPurchase.authorId）でも当たる', async () => {
    const c = await makeContent('purchase-author');
    await db.contentPurchase.create({ data: { contentId: c.id, authorId: cre } });
    const r = await relatedContents(db, new Set(), new Set([cre]));
    expect(r.byCreator.get(cre)?.map((h) => h.id)).toEqual([c.id]);
  });

  it('ゴミ箱は出ず、子（parentContentId 付き）は出る', async () => {
    const parent = await makeContent('本体');
    const child = await makeContent('子', { parentContentId: parent.id });
    const trashed = await makeContent('削除済み', { deletedAt: new Date() });
    for (const c of [parent, child, trashed]) {
      await db.contentPurchase.create({ data: { contentId: c.id, publisherId: pub } });
    }
    const hits = (await relatedContents(db, new Set([pub]), new Set())).byPublisher.get(pub) ?? [];
    expect(hits.map((h) => h.id).sort()).toEqual([parent.id, child.id].sort());
    expect(hits.find((h) => h.id === child.id)?.parentContentId).toBe(parent.id);
  });

  it('同じ作品が複数の作者で当たっても各バケットに入る', async () => {
    const other = (await db.creator.create({ data: { name: '共作者' } })).id;
    const c = await makeContent('共作');
    for (const id of [cre, other]) {
      await db.contentCreatorAssignment.create({
        data: { contentId: c.id, creatorId: id, creatorTypeId: 'ctype' }
      });
    }
    const r = await relatedContents(db, new Set(), new Set([cre, other]));
    expect(r.byCreator.get(cre)?.[0].id).toBe(c.id);
    expect(r.byCreator.get(other)?.[0].id).toBe(c.id);
  });

  it('空集合では DB を引かない', async () => {
    const spy = vi.spyOn(db.contentPurchase, 'findMany');
    const r = await relatedContents(db, new Set(), new Set());
    expect(spy).not.toHaveBeenCalled();
    expect(r.byPublisher.size + r.byCreator.size).toBe(0);
  });
});
