// @vitest-environment node
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { createTestDb } from '../../../test/createTestApp';
import { relatedCollected } from './relatedCollected';
import { titleInfo } from './titleCompare';
import type { OwnedCollectedIndex, OwnedCollectedRow } from './ownedCollectedIndex';

// platform / publisher / creator を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test247.db');
let platformId: number;
let seq = 0;

function row(p: Partial<OwnedCollectedRow>): OwnedCollectedRow {
  seq += 1;
  return {
    id: seq,
    platformId,
    externalId: `e${seq}`,
    info: titleInfo('作品'),
    publisher: null,
    publisherExternalId: null,
    primaryCreator: null,
    primaryCreatorExternalId: null,
    creatorNames: [],
    ...p
  };
}
const indexOf = (rows: OwnedCollectedRow[]): OwnedCollectedIndex => ({
  rows,
  byId: new Map(rows.map((r) => [r.id, r])),
  byKey: new Map()
});
const none = new Set<number>();

describe('relatedCollected', () => {
  beforeEach(async () => {
    await db.collectedSitePublisher.deleteMany();
    await db.collectedPayeeCreator.deleteMany();
    await db.publisherAlias.deleteMany();
    await db.creatorAlias.deleteMany();
    await db.publisher.deleteMany();
    await db.creator.deleteMany();
    await db.platform.deleteMany();
    platformId = (await db.platform.create({ data: { name: 'siteA' } })).id;
  });
  afterEach(() => vi.restoreAllMocks());

  it('出版社: 名前・別名で当たる', async () => {
    const p = await db.publisher.create({ data: { name: 'サークル' } });
    await db.publisherAlias.create({ data: { name: '旧サークル', publisherId: p.id } });
    const byName = row({ publisher: 'サークル' });
    const byAlias = row({ publisher: '旧サークル' });
    const other = row({ publisher: '無関係' });
    const r = await relatedCollected(db, indexOf([byName, byAlias, other]), new Set([p.id]), none);
    expect(r.byPublisher.get(p.id)?.sort()).toEqual([byName.id, byAlias.id].sort());
  });

  it('出版社: 採録の外部 ID が別の Publisher に対応していれば、名前が一致しても当たらない', async () => {
    const target = await db.publisher.create({ data: { name: 'サークル' } });
    const other = await db.publisher.create({ data: { name: '別団体' } });
    await db.collectedSitePublisher.create({
      data: { platformId, publisherExternalId: 'x1', publisherId: other.id }
    });
    const r1 = row({ publisher: 'サークル', publisherExternalId: 'x1' });
    const r = await relatedCollected(db, indexOf([r1]), new Set([target.id, other.id]), none);
    expect(r.byPublisher.get(target.id)).toBeUndefined();
    expect(r.byPublisher.get(other.id)).toEqual([r1.id]);
  });

  it('出版社: 名前が合わなくても外部 ID の対応で当たる', async () => {
    const p = await db.publisher.create({ data: { name: 'サークル' } });
    await db.collectedSitePublisher.create({
      data: { platformId, publisherExternalId: 'x1', publisherId: p.id }
    });
    const r1 = row({ publisher: '表記ゆれ', publisherExternalId: 'x1' });
    const r = await relatedCollected(db, indexOf([r1]), new Set([p.id]), none);
    expect(r.byPublisher.get(p.id)).toEqual([r1.id]);
  });

  it('出版社: 本名と別名が別の Publisher に当たれば本名が勝つ', async () => {
    const a = await db.publisher.create({ data: { name: 'A社' } });
    const b = await db.publisher.create({ data: { name: 'B社' } });
    await db.publisherAlias.create({ data: { name: 'B社', publisherId: a.id } });
    const r1 = row({ publisher: 'B社' });
    const r = await relatedCollected(db, indexOf([r1]), new Set([a.id, b.id]), none);
    expect(r.byPublisher.get(a.id)).toBeUndefined();
    expect(r.byPublisher.get(b.id)).toEqual([r1.id]);
  });

  it('作者: 名前（primaryCreator と creatorNames）・別名で当たる', async () => {
    const c = await db.creator.create({ data: { name: '作者' } });
    await db.creatorAlias.create({ data: { name: 'ペン', creatorId: c.id } });
    const a = row({ primaryCreator: '作者' });
    const b = row({ creatorNames: ['ペン'] });
    const r = await relatedCollected(db, indexOf([a, b]), none, new Set([c.id]));
    expect(r.byCreator.get(c.id)?.sort()).toEqual([a.id, b.id].sort());
  });

  it('作者: 名前が 2 人に当たる採録は作者で当たらない', async () => {
    const c1 = await db.creator.create({ data: { name: '同名' } });
    const c2 = await db.creator.create({ data: { name: '同名' } });
    const r1 = row({ primaryCreator: '同名' });
    const r = await relatedCollected(db, indexOf([r1]), none, new Set([c1.id, c2.id]));
    expect(r.byCreator.size).toBe(0);
  });

  it('作者: CollectedPayeeCreator の対応で当たる', async () => {
    const c = await db.creator.create({ data: { name: '作者' } });
    await db.collectedPayeeCreator.create({
      data: { platformId, payeeExternalId: 'c1', creatorId: c.id }
    });
    const r1 = row({ primaryCreator: '表記ゆれ', primaryCreatorExternalId: 'c1' });
    const r = await relatedCollected(db, indexOf([r1]), none, new Set([c.id]));
    expect(r.byCreator.get(c.id)).toEqual([r1.id]);
  });

  it('索引に無い採録は出ない', async () => {
    const p = await db.publisher.create({ data: { name: 'サークル' } });
    const r = await relatedCollected(db, indexOf([]), new Set([p.id]), none);
    expect(r.byPublisher.size).toBe(0);
  });

  it('空集合では DB を引かない', async () => {
    const spy = vi.spyOn(db.publisher, 'findMany');
    const spy2 = vi.spyOn(db.creator, 'findMany');
    await relatedCollected(db, indexOf([row({ publisher: 'x' })]), none, none);
    expect(spy).not.toHaveBeenCalled();
    expect(spy2).not.toHaveBeenCalled();
  });
});
