// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import { createTestDb } from '../../../test/createTestApp';
import { lookupPublisherId } from '../../entityResolver';
import { findPublisherCandidates } from './findPublisherCandidates';

// publisher を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test219.db');

beforeEach(async () => {
  await db.publisherAlias.deleteMany();
  await db.publisher.deleteMany();
});
afterAll(async () => {
  await db.publisherAlias.deleteMany();
  await db.publisher.deleteMany();
  await db.$disconnect();
});

describe('findPublisherCandidates', () => {
  it('本名が一致すれば via=name で target の列を返す', async () => {
    const p = await db.publisher.create({
      data: { name: '出版A', nameReading: 'しゅっぱんえー', iconPath: 'icons/a.webp' }
    });
    const m = await findPublisherCandidates(db, ['出版A', '無い名前']);
    expect(m.size).toBe(1);
    expect(m.get('出版A')).toEqual({
      via: 'name',
      target: { id: p.id, name: '出版A', iconPath: 'icons/a.webp', nameReading: 'しゅっぱんえー' }
    });
  });

  it('別名が一致すれば via=alias で本体の Publisher を返す', async () => {
    const p = await db.publisher.create({ data: { name: '本体' } });
    await db.publisherAlias.create({ data: { name: '別名X', publisherId: p.id } });
    const m = await findPublisherCandidates(db, ['別名X']);
    expect(m.get('別名X')).toEqual({
      via: 'alias',
      target: { id: p.id, name: '本体', iconPath: null, nameReading: null }
    });
  });

  it('本名の一致を別名の一致より優先する', async () => {
    const byName = await db.publisher.create({ data: { name: '同名' } });
    const other = await db.publisher.create({ data: { name: '別の出版社' } });
    await db.publisherAlias.create({ data: { name: '同名', publisherId: other.id } });
    const m = await findPublisherCandidates(db, ['同名']);
    expect(m.get('同名')?.via).toBe('name');
    expect(m.get('同名')?.target.id).toBe(byName.id);
  });

  it('NFD の入力は NFC に直して引き、鍵は入力のままにする', async () => {
    const nfc = 'バラード社';
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);
    const p = await db.publisher.create({ data: { name: nfc } });
    const m = await findPublisherCandidates(db, [nfd]);
    expect(m.get(nfd)?.target.id).toBe(p.id);
  });

  it('IN を 500 件ずつに区切っても全件引ける（501 件）', async () => {
    const names = Array.from({ length: 501 }, (_, i) => `出版社${i}`);
    await db.publisher.createMany({ data: names.map((name) => ({ name })) });
    const m = await findPublisherCandidates(db, names);
    expect(m.size).toBe(501);
    expect(m.get('出版社500')?.via).toBe('name');
  });

  it('lookupPublisherId と同じ id になる', async () => {
    const a = await db.publisher.create({ data: { name: '本名社' } });
    const b = await db.publisher.create({ data: { name: '別名の持ち主' } });
    await db.publisherAlias.create({ data: { name: '通称', publisherId: b.id } });
    const names = ['本名社', '通称', '誰でもない'];
    const m = await findPublisherCandidates(db, names);
    for (const n of names) {
      expect(m.get(n)?.target.id ?? null).toBe(await lookupPublisherId(n, db));
    }
    expect(m.get('本名社')?.target.id).toBe(a.id);
  });

  it('空の入力では DB に触れない', async () => {
    const spy = vi.spyOn(db.publisher, 'findMany');
    const m = await findPublisherCandidates(db, []);
    expect(m.size).toBe(0);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
