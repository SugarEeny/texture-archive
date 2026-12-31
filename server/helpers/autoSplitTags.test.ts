// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { createTestDb } from '../test/createTestApp';
import { lookupTagIds, resolveUniqueTagIds } from './tagResolver';
import { lookupAutoSplitTagIds } from './autoSplitTags';

// タグとカテゴリーを無条件 deleteMany するため専用 numbered DB
const db = createTestDb('test302.db');
let mika: number;
let swimsuit: number;
let costumeId: number;

const tag = async (title: string, categoryId: number | null = null, aliases: string[] = []) =>
  (
    await db.tag.create({
      data: { title, categoryId, aliases: { create: aliases.map((name) => ({ name })) } }
    })
  ).id;

beforeEach(async () => {
  await db.tag.deleteMany();
  await db.tagCategory.deleteMany();
  const costume = await db.tagCategory.create({ data: { name: '衣装', autoSplit: true } });
  costumeId = costume.id;
  mika = await tag('聖園ミカ', null, ['ミカ']);
  swimsuit = await tag('水着', costumeId);
});
afterAll(async () => {
  await db.$disconnect();
});

describe('「キャラ(衣装)」を両方のタグに分ける', () => {
  it.each(['聖園ミカ(水着)', '聖園ミカ（水着）', '聖園ミカ (水着)', 'ミカ(水着)'])(
    '%s は 聖園ミカ + 水着',
    async (name) => {
      expect(await lookupTagIds(name, db)).toEqual([mika, swimsuit]);
    }
  );

  it('NFD で届いても分ける', async () => {
    const drum = await tag('ドラム', costumeId);
    const nfd = '聖園ミカ(ドラム)'.normalize('NFD');
    expect(nfd).not.toBe('聖園ミカ(ドラム)');
    expect(await lookupTagIds(nfd, db)).toEqual([mika, drum]);
  });

  it('保存では、新しいタグを作らずに両方を付ける', async () => {
    const before = await db.tag.count();
    expect(await resolveUniqueTagIds([{ name: '聖園ミカ(水着)' }, { name: '水着' }], db)).toEqual([
      mika,
      swimsuit
    ]);
    expect(await db.tag.count()).toBe(before);
  });

  it('同じ文字列のタグや別名があれば、そちらが先', async () => {
    const own = await tag('聖園ミカ(水着)');
    const aliased = await tag('別のタグ', null, ['ミカ(水着)']);
    expect(await lookupTagIds('聖園ミカ(水着)', db)).toEqual([own]);
    expect(await lookupTagIds('ミカ(水着)', db)).toEqual([aliased]);
  });

  it.each([
    ['衣装が未登録', '聖園ミカ(臨戦)'],
    ['キャラが未登録', '小鳥遊ホシノ(水着)'],
    ['括弧が無い', '聖園ミカ水着'],
    ['括弧が 2 つ', '聖園ミカ(水着)(限定)'],
    ['キャラと衣装が逆', '水着(聖園ミカ)']
  ])('%s: 分けない', async (_, name) => {
    expect(await lookupTagIds(name, db)).toEqual([]);
  });

  it('括弧の中が、印の無いカテゴリーのタグなら分けない', async () => {
    const work = await db.tagCategory.create({ data: { name: '原作' } });
    await tag('作品A', work.id);
    expect(await lookupTagIds('聖園ミカ(作品A)', db)).toEqual([]);
  });

  it('どちらかが 1 つに決まらなければ分けない', async () => {
    await tag('別のミカ', null, ['ミカ']);
    expect(await lookupTagIds('ミカ(水着)', db)).toEqual([]);
    const parent = await tag('作品A');
    await db.tag.create({ data: { title: '聖園ミカ', primaryParentId: parent } });
    expect(await lookupTagIds('聖園ミカ(水着)', db)).toEqual([]);
  });

  it('まとめて引くと、分けられた名前だけを届いた表記のまま返す', async () => {
    const names = ['聖園ミカ(水着)', 'ミカ（水着）', '聖園ミカ(臨戦)', '日常'];
    expect(await lookupAutoSplitTagIds(names, db)).toEqual(
      new Map([
        ['聖園ミカ(水着)', [mika, swimsuit]],
        ['ミカ（水着）', [mika, swimsuit]]
      ])
    );
  });
});
