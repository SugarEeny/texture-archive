// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import path from 'path';
import { createDb } from '../prismaClient';
import { loadImportTargets } from './loadImportTargets';

// content / 採録 / プラットフォームを無条件 deleteMany するため専用 numbered DB（test284）
const db = createDb(`file:${path.resolve(__dirname, '../../../prisma/test284.db')}`);
let siteA: number;
let siteB: number;

beforeEach(async () => {
  await db.collectedMetadata.deleteMany();
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  await db.platform.deleteMany();
  for (const id of ['manga', 'article']) {
    await db.contentType.upsert({ where: { id }, create: { id, name: id }, update: {} });
  }
  siteA = (await db.platform.create({ data: { name: 'サイトA', type: 'purchase' } })).id;
  siteB = (await db.platform.create({ data: { name: 'サイトB', type: 'purchase' } })).id;
});
afterAll(async () => {
  await db.$disconnect();
});

const collect = (platformId: number, externalId: string, title: string | null) =>
  db.collectedMetadata.create({
    data: {
      platformId,
      externalId,
      title,
      url: 'https://example.com/',
      payload: '{}',
      moduleVersion: 1,
      collectedAt: new Date()
    }
  });
const work = (title: string, over: object = {}) =>
  db.content.create({ data: { title, contentTypeId: 'manga', ...over } });

describe('loadImportTargets', () => {
  it('同じ ID の採録と作品は、作品を主にして 1 つにまとめる', async () => {
    const c = await collect(siteA, '100', '採録の題名');
    const w = await work('直した題名', { platformId: siteA, externalId: '100' });
    expect(await loadImportTargets(db, siteA)).toEqual([
      { contentId: w.id, collectedId: c.id, externalId: '100', title: '直した題名', state: 'open' }
    ]);
  });

  it('ファイルのある作品・借りている作品・記事は、ファイルを付けられない', async () => {
    const lender = await work('貸し元', { path: 'contents/1' });
    await work('借り手', { fileSourceContentId: lender.id });
    await work('記事', { contentTypeId: 'article' });
    const targets = await loadImportTargets(db, null);
    expect(targets.map((t) => t.state)).toEqual(['hasFiles', 'hasFiles', 'hasFiles']);
  });

  it('ゴミ箱の作品は trashed で渡し、差分（子の作品）は渡さない', async () => {
    const parent = await work('本体', { deletedAt: new Date() });
    await work('差分', { parentContentId: parent.id });
    expect(await loadImportTargets(db, null)).toMatchObject([
      { contentId: parent.id, state: 'trashed' }
    ]);
  });

  // 別のサイトで買った同じ題名の作品に、このサイトのファイルを付けないため
  it('プラットフォームを指定したら、ほかのプラットフォームの採録・作品を外す', async () => {
    await collect(siteA, '100', 'A の採録');
    await collect(siteB, '100', 'B の採録');
    await work('B の作品', { platformId: siteB });
    await work('プラットフォーム未設定の作品');
    const titles = (await loadImportTargets(db, siteA)).map((t) => t.title).sort();
    expect(titles).toEqual(['A の採録', 'プラットフォーム未設定の作品']);
  });

  // 同じ番号が別のサイトの別の作品を指すので、ID では引けない
  it('プラットフォームを指定しなければ全部を渡し、ID は null にする', async () => {
    await collect(siteA, '100', 'A の採録');
    await collect(siteB, '100', 'B の採録');
    const targets = await loadImportTargets(db, null);
    expect(targets.map((t) => [t.title, t.externalId]).sort()).toEqual([
      ['A の採録', null],
      ['B の採録', null]
    ]);
  });

  it('題名の取れていない採録は、題名を空文字で渡す', async () => {
    await collect(siteA, '100', null);
    expect(await loadImportTargets(db, siteA)).toMatchObject([{ title: '', externalId: '100' }]);
  });
});
