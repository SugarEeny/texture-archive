import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestDb } from '../test/createTestApp';

const db = createTestDb('test193.db');
const SUFFIX = `mk${Date.now()}`;

async function keyOf(table: string, col: string, id: number): Promise<string | null> {
  const rows = await db.$queryRawUnsafe<{ k: string | null }[]>(
    `SELECT ${col} AS k FROM ${table} WHERE id = ?`,
    id
  );
  return rows[0]?.k ?? null;
}

describe('createDb の照合キー自動補完', () => {
  let contentTypeId = '';

  beforeAll(async () => {
    const ct = await db.contentType.upsert({
      where: { id: 'mk-ct' },
      create: { id: 'mk-ct', name: 'mk-ct' } as never,
      update: {}
    });
    contentTypeId = ct.id;
  });
  afterAll(async () => {
    await db.$disconnect();
  });

  it('対話型トランザクションの中でもキーが埋まる', async () => {
    const c = await db.$transaction(async (tx) =>
      tx.content.create({ data: { title: `サイバーパンク${SUFFIX}`, contentTypeId } })
    );
    expect(await keyOf('contents', 'title_key', c.id)).toBe(`さいばーぱんく${SUFFIX}`);
  });

  it('create / update / upsert / createMany でキーが埋まる', async () => {
    const c = await db.content.create({ data: { title: 'アイウ', contentTypeId } });
    expect(await keyOf('contents', 'title_key', c.id)).toBe('あいう');
    await db.content.update({ where: { id: c.id }, data: { title: 'カキク' } });
    expect(await keyOf('contents', 'title_key', c.id)).toBe('かきく');

    const t = await db.tag.create({ data: { title: `タグ${SUFFIX}` } });
    expect(await keyOf('tags', 'title_key', t.id)).toBe(`たぐ${SUFFIX}`);
    await db.tag.upsert({
      where: { id: t.id },
      create: { title: 'x' },
      update: { title: `タグ2${SUFFIX}` }
    });
    expect(await keyOf('tags', 'title_key', t.id)).toBe(`たぐ2${SUFFIX}`);
    const u = await db.tag.upsert({
      where: { id: -1 },
      create: { title: `ウ${SUFFIX}` },
      update: {}
    });
    expect(await keyOf('tags', 'title_key', u.id)).toBe(`う${SUFFIX}`);

    await db.creator.createMany({ data: [{ name: `サク${SUFFIX}` }, { name: `シク${SUFFIX}` }] });
    const rows = await db.$queryRaw<{ name_key: string }[]>`
      SELECT name_key FROM creators WHERE name LIKE ${'%' + SUFFIX} ORDER BY name_key`;
    expect(rows.map((r) => r.name_key)).toEqual([`さく${SUFFIX}`, `しく${SUFFIX}`]);
  });

  it('入れ子で作った別名にキーが埋まる', async () => {
    const p = await db.publisher.create({
      data: { name: `出版${SUFFIX}`, aliases: { create: [{ name: `カタカナ${SUFFIX}` }] } }
    });
    const rows = await db.$queryRaw<{ name_key: string }[]>`
      SELECT name_key FROM publisher_aliases WHERE publisher_id = ${p.id}`;
    expect(rows.map((r) => r.name_key)).toEqual([`かたかな${SUFFIX}`]);
  });

  it('Publisher の読みのキーが create / update / updateMany / tx で埋まり、null で NULL に戻る', async () => {
    const p = await db.publisher.create({
      data: { name: `読み${SUFFIX}`, nameReading: `カナ${SUFFIX}` }
    });
    expect(await keyOf('publishers', 'name_reading_key', p.id)).toBe(`かな${SUFFIX}`);

    await db.publisher.update({ where: { id: p.id }, data: { nameReading: `キナ${SUFFIX}` } });
    expect(await keyOf('publishers', 'name_reading_key', p.id)).toBe(`きな${SUFFIX}`);

    await db.publisher.updateMany({ where: { id: p.id }, data: { nameReading: `クナ${SUFFIX}` } });
    expect(await keyOf('publishers', 'name_reading_key', p.id)).toBe(`くな${SUFFIX}`);

    await db.$transaction(async (tx) =>
      tx.publisher.update({ where: { id: p.id }, data: { nameReading: `ケナ${SUFFIX}` } })
    );
    expect(await keyOf('publishers', 'name_reading_key', p.id)).toBe(`けな${SUFFIX}`);

    await db.publisher.update({ where: { id: p.id }, data: { nameReading: null } });
    expect(await keyOf('publishers', 'name_reading_key', p.id)).toBeNull();
  });

  it('通常の findMany の結果にキー列が出ない', async () => {
    const rows = await db.content.findMany({ take: 1 });
    expect(rows[0]).not.toHaveProperty('titleKey');
    const tags = await db.tag.findMany({ take: 1 });
    expect(tags[0] ?? {}).not.toHaveProperty('titleKey');
    const pubs = await db.publisher.findMany({ take: 1 });
    expect(pubs[0] ?? {}).not.toHaveProperty('nameReadingKey');
  });
});
