// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb } from '../../../test/createTestApp';
import { resolveQueryEntities } from './resolveQueryEntities';
import type { OwnedElsewhereWork } from './ownedElsewhereSchema';

// platform / publisher / creator を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test244.db');

const work = (p: Partial<OwnedElsewhereWork> = {}): OwnedElsewhereWork => ({
  platform: 'siteA',
  externalId: 'x',
  title: '題名',
  ...p
});

async function clean() {
  await db.collectedSitePublisher.deleteMany();
  await db.collectedPayeeCreator.deleteMany();
  await db.publisherAlias.deleteMany();
  await db.creatorAlias.deleteMany();
  await db.platformAlias.deleteMany();
  await db.publisher.deleteMany();
  await db.creator.deleteMany();
  await db.platform.deleteMany();
}

describe('resolveQueryEntities', () => {
  let platformId: number;
  beforeEach(async () => {
    await clean();
    platformId = (await db.platform.create({ data: { name: 'siteA' } })).id;
  });

  it('platform を名前で引く。未登録は null で、名前の解決は続く', async () => {
    const pub = await db.publisher.create({ data: { name: 'サークル' } });
    const [ok, unknown] = await resolveQueryEntities(db, [
      work(),
      work({ platform: '未登録', publisher: 'サークル', publisherExternalId: 'e1' })
    ]);
    expect(ok.platformId).toBe(platformId);
    expect(unknown.platformId).toBeNull();
    expect(unknown.publisherId).toBe(pub.id);
  });

  it('publisherExternalId の対応が名前より勝つ', async () => {
    const remembered = await db.publisher.create({ data: { name: '覚えた先' } });
    const byName = await db.publisher.create({ data: { name: 'サークル' } });
    await db.collectedSitePublisher.create({
      data: { platformId, publisherExternalId: 'e1', publisherId: remembered.id }
    });
    const [r] = await resolveQueryEntities(db, [
      work({ publisher: 'サークル', publisherExternalId: 'e1' })
    ]);
    expect(r.publisherId).toBe(remembered.id);
    expect(r.publisherId).not.toBe(byName.id);
  });

  it('出版社: 別名で解決し、本名と別名が別なら本名が勝つ', async () => {
    const a = await db.publisher.create({ data: { name: 'A社' } });
    const b = await db.publisher.create({ data: { name: 'B社' } });
    await db.publisherAlias.create({ data: { name: '旧A', publisherId: a.id } });
    await db.publisherAlias.create({ data: { name: 'B社', publisherId: a.id } });
    const [viaAlias, nameWins, none] = await resolveQueryEntities(db, [
      work({ publisher: '旧A' }),
      work({ publisher: 'B社' }),
      work({ publisher: 'どこにも無い' })
    ]);
    expect(viaAlias.publisherId).toBe(a.id);
    expect(nameWins.publisherId).toBe(b.id);
    expect(none.publisherId).toBeNull();
  });

  it('作者: 同名 2 人は解決しない・別名で 1 人に決まれば解決', async () => {
    await db.creator.create({ data: { name: '同名' } });
    await db.creator.create({ data: { name: '同名' } });
    const solo = await db.creator.create({ data: { name: '本名' } });
    await db.creatorAlias.create({ data: { name: 'ペンネーム', creatorId: solo.id } });
    const [dup, alias] = await resolveQueryEntities(db, [
      work({ primaryCreator: '同名' }),
      work({ primaryCreator: 'ペンネーム' })
    ]);
    expect(dup.creatorIds.size).toBe(0);
    expect([...alias.creatorIds]).toEqual([solo.id]);
  });

  it('作者: 本名と別名が同じ人なら 1 人として解決する', async () => {
    const c = await db.creator.create({ data: { name: '本名' } });
    await db.creatorAlias.create({ data: { name: '本名', creatorId: c.id } });
    const [r] = await resolveQueryEntities(db, [work({ primaryCreator: '本名' })]);
    expect([...r.creatorIds]).toEqual([c.id]);
  });

  it('作者: primaryCreatorExternalId の対応と creators[].name が集合に入る', async () => {
    const remembered = await db.creator.create({ data: { name: '覚えた人' } });
    const other = await db.creator.create({ data: { name: '別の人' } });
    await db.collectedPayeeCreator.create({
      data: { platformId, payeeExternalId: 'c1', creatorId: remembered.id }
    });
    const [r] = await resolveQueryEntities(db, [
      work({
        primaryCreatorExternalId: 'c1',
        creators: [{ name: '別の人', sourceRole: 'イラスト' }]
      })
    ]);
    expect(r.creatorIds).toEqual(new Set([remembered.id, other.id]));
  });

  it('未登録 platform では ID の経路を飛ばし、名前の解決は続く', async () => {
    const c = await db.creator.create({ data: { name: '作者' } });
    const p = await db.publisher.create({ data: { name: 'サークル' } });
    await db.collectedSitePublisher.create({
      data: { platformId, publisherExternalId: 'e1', publisherId: p.id }
    });
    const [r] = await resolveQueryEntities(db, [
      work({ platform: '未登録', publisherExternalId: 'e1', primaryCreator: '作者' })
    ]);
    expect(r.platformId).toBeNull();
    expect(r.publisherId).toBeNull();
    expect([...r.creatorIds]).toEqual([c.id]);
  });

  it('50 件で名前が重複しても各件に入る（入力と同順）', async () => {
    const a = await db.publisher.create({ data: { name: 'A社' } });
    const b = await db.publisher.create({ data: { name: 'B社' } });
    const works = Array.from({ length: 50 }, (_, i) => work({ publisher: i % 2 ? 'B社' : 'A社' }));
    const out = await resolveQueryEntities(db, works);
    expect(out).toHaveLength(50);
    out.forEach((r, i) => expect(r.publisherId).toBe(i % 2 ? b.id : a.id));
  });

  it('NFD の名前も解決する', async () => {
    const nfc = 'バラード社';
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);
    const p = await db.publisher.create({ data: { name: nfc } });
    const [r] = await resolveQueryEntities(db, [work({ publisher: nfd })]);
    expect(r.publisherId).toBe(p.id);
  });
});
