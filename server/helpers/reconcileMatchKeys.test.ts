// @vitest-environment node
/**
 * 照合キーの埋め戻し。**`prisma/test194.db` はこのファイル専用**（全テーブルを deleteMany する）。
 * 並行で入る書き込み時の自動補完に依存しないよう、行は生 SQL で作る。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { createTestDb } from '../test/createTestApp';
import { reconcileMatchKeys } from './reconcileMatchKeys';
import { toMatchKey } from './matchKey';

const db = createTestDb('test194.db');

const TABLES = [
  'contents',
  'creator_aliases',
  'creators',
  'publisher_aliases',
  'publishers',
  'series_aliases',
  'series',
  'tag_aliases',
  'tags',
  'platforms'
];

async function keyOf(table: string, col: string, keyCol: string, value: string) {
  const rows = await db.$queryRawUnsafe<{ k: string | null }[]>(
    `SELECT ${keyCol} AS k FROM ${table} WHERE ${col} = ?`,
    value
  );
  return rows[0]?.k;
}

async function insertContent(title: string, key: string | null) {
  await db.$executeRawUnsafe(
    `INSERT INTO contents (title, title_key, content_type_id) VALUES (?, ?, 'manga')`,
    title,
    key
  );
}

beforeEach(async () => {
  for (const t of TABLES) await db.$executeRawUnsafe(`DELETE FROM ${t}`);
  await db.$executeRawUnsafe(
    `INSERT OR IGNORE INTO content_types (id, name) VALUES ('manga', 'm')`
  );
});

afterAll(async () => {
  await db.$disconnect();
});

describe('reconcileMatchKeys', () => {
  it('NULL と古いキーの行だけ直し、件数を返す。2 回目は 0 件', async () => {
    await insertContent('ハロー', null);
    await insertContent('ワールド', 'ふるい');
    await insertContent('ABC', 'abc');

    expect(await reconcileMatchKeys(db)).toBe(2);
    expect(await keyOf('contents', 'title', 'title_key', 'ハロー')).toBe('はろー');
    expect(await keyOf('contents', 'title', 'title_key', 'ワールド')).toBe('わーるど');
    expect(await keyOf('contents', 'title', 'title_key', 'ABC')).toBe('abc');

    expect(await reconcileMatchKeys(db)).toBe(0);
  });

  it('複合主キーの別名テーブルでも直る', async () => {
    await db.$executeRawUnsafe(`INSERT INTO tags (title) VALUES ('t')`);
    const [{ id }] = await db.$queryRawUnsafe<{ id: number }[]>(`SELECT id FROM tags`);
    await db.$executeRawUnsafe(
      `INSERT INTO tag_aliases (name, tag_id, name_key) VALUES ('ネコ', ?, NULL)`,
      id
    );

    expect(await reconcileMatchKeys(db)).toBeGreaterThanOrEqual(1);
    expect(await keyOf('tag_aliases', 'name', 'name_key', 'ネコ')).toBe('ねこ');
    expect(await keyOf('tags', 'title', 'title_key', 't')).toBe('t');
  });

  it('NFD の題名は NFC で畳んだキーになる', async () => {
    const nfc = 'バラード';
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);
    await insertContent(nfd, null);

    await reconcileMatchKeys(db);

    expect(await keyOf('contents', 'title', 'title_key', nfd)).toBe(toMatchKey(nfc));
    expect(toMatchKey(nfc)).toBe('ばらーど');
  });

  it('全 10 テーブルを直す', async () => {
    await db.$executeRawUnsafe(`INSERT INTO creators (name) VALUES ('ア')`);
    await db.$executeRawUnsafe(`INSERT INTO publishers (name) VALUES ('イ')`);
    await db.$executeRawUnsafe(`INSERT INTO series (title) VALUES ('ウ')`);
    await db.$executeRawUnsafe(`INSERT INTO platforms (name) VALUES ('エ')`);
    await db.$executeRawUnsafe(`UPDATE creators SET name_key = NULL`);
    await db.$executeRawUnsafe(`UPDATE publishers SET name_key = NULL`);
    await db.$executeRawUnsafe(`UPDATE series SET title_key = NULL`);
    await db.$executeRawUnsafe(`UPDATE platforms SET name_key = NULL`);

    expect(await reconcileMatchKeys(db)).toBe(4);
    expect(await keyOf('creators', 'name', 'name_key', 'ア')).toBe('あ');
    expect(await keyOf('publishers', 'name', 'name_key', 'イ')).toBe('い');
    expect(await keyOf('series', 'title', 'title_key', 'ウ')).toBe('う');
    expect(await keyOf('platforms', 'name', 'name_key', 'エ')).toBe('え');
  });

  it('パブリッシャーの読みのキーを直し、読みが NULL なら古いキーも NULL に戻す', async () => {
    await db.$executeRawUnsafe(
      `INSERT INTO publishers (name, name_key, name_reading, name_reading_key) VALUES
         ('P', 'p', 'カナ', NULL), ('Q', 'q', NULL, 'ふるい')`
    );

    expect(await reconcileMatchKeys(db)).toBe(2);
    expect(await keyOf('publishers', 'name', 'name_reading_key', 'P')).toBe('かな');
    expect(await keyOf('publishers', 'name', 'name_reading_key', 'Q')).toBeNull();

    expect(await reconcileMatchKeys(db)).toBe(0);
  });
});
