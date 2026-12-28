// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import * as fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../../../test/createTestApp';
import { ensureTestUser, TEST_USER_ID } from '../../../test/stubAuth';
import { toMatchKey } from '../../matchKey';
import { applyPromote } from './applyPromote';

const failure = vi.hoisted(() => ({ ids: new Set<number>() }));
vi.mock('../../contentArticle/articleVariantService', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../contentArticle/articleVariantService')>();
  return {
    ...actual,
    updateArticleBody: (...args: Parameters<typeof actual.updateArticleBody>) => {
      if (failure.ids.has(args[2])) throw new Error('boom');
      return actual.updateArticleBody(...args);
    }
  };
});

// content 系を無条件 deleteMany するため専用 numbered DB（test240）を使う
const db = createTestDb('test240.db');
let dataDir: string;
let seq = 0;

async function make(
  title: string,
  over: Record<string, unknown> = {},
  contentTypeId = 'manga'
): Promise<number> {
  const rel = `contents/other/w${++seq}`;
  const c = await db.content.create({ data: { title, contentTypeId, path: rel, ...over } });
  fs.mkdirSync(path.join(dataDir, rel), { recursive: true });
  return c.id;
}

async function makeArticle(title: string, body: string, over: Record<string, unknown> = {}) {
  const id = await make(title, over, 'article');
  const row = await db.content.findUniqueOrThrow({ where: { id } });
  fs.writeFileSync(path.join(dataDir, row.path!, 'article.md'), body, 'utf8');
  await db.contentFile.create({ data: { contentId: id, fileIndex: 0, fileName: 'article.md' } });
  return id;
}

async function bodyOf(id: number): Promise<string> {
  const row = await db.content.findUniqueOrThrow({ where: { id } });
  return fs.readFileSync(path.join(dataDir, row.path!, 'article.md'), 'utf8');
}

const get = (id: number) => db.content.findUniqueOrThrow({ where: { id } });

beforeEach(async () => {
  failure.ids.clear();
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-promote-'));
  await ensureTestUser(db);
  await db.viewSession.deleteMany();
  await db.contentDiffGroupMember.deleteMany();
  await db.contentListItem.deleteMany();
  await db.contentList.deleteMany();
  await db.priceRecord.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.contentTagAssignment.deleteMany();
  await db.contentCreatorAssignment.deleteMany();
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  for (const [id, name] of [
    ['manga', '漫画'],
    ['article', '記事']
  ] as const) {
    await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
  }
  for (const id of ['r-all', 'r-adult']) {
    await db.maturityRating.upsert({ where: { id }, create: { id, name: id }, update: {} });
  }
  await db.platform.upsert({ where: { name: 'P1' }, create: { name: 'P1' }, update: {} });
  await db.publisher.upsert({ where: { name: 'Pub1' }, create: { name: 'Pub1' }, update: {} });
  await db.publisher.upsert({ where: { name: 'Pub2' }, create: { name: 'Pub2' }, update: {} });
});
afterEach(() => fs.rmSync(dataDir, { recursive: true, force: true }));
afterAll(async () => {
  await db.$disconnect();
});

describe('applyPromote（交換と付け替え）', () => {
  it('単値・関連行を交換し、残すものは残し、親と履歴・差分グループを付け替える', async () => {
    const platform = await db.platform.findUniqueOrThrow({ where: { name: 'P1' } });
    const pub1 = await db.publisher.findUniqueOrThrow({ where: { name: 'Pub1' } });
    const pub2 = await db.publisher.findUniqueOrThrow({ where: { name: 'Pub2' } });
    const d1 = new Date('2020-01-01T00:00:00Z');
    const d2 = new Date('2022-02-02T00:00:00Z');
    const main = await make('ほんたい', {
      platformId: platform.id,
      externalId: 'X1',
      score: 5,
      createdAt: d1,
      maturityRatingId: 'r-adult',
      diffGroupVersion: 2,
      diffGroupsEditedAt: d1,
      thumbnailPath: 'thumb-main.webp'
    });
    const target = await make('差分', {
      parentContentId: main,
      platformId: platform.id,
      externalId: 'X2',
      score: 1,
      createdAt: d2,
      label: '表紙違い',
      thumbnailPath: 'thumb-target.webp'
    });
    const sib = await make('兄弟', { parentContentId: main });
    const sibDeleted = await make('削除済み兄弟', { parentContentId: main, deletedAt: d1 });

    await db.contentPurchase.create({ data: { contentId: main, publisherId: pub1.id } });
    await db.contentPurchase.create({ data: { contentId: target, publisherId: pub2.id } });
    const tag = await db.tag.create({ data: { title: 'タグ' } });
    await db.contentTagAssignment.create({ data: { contentId: main, tagId: tag.id } });
    await db.priceRecord.create({ data: { contentId: main, priceType: 'paid', price: 100 } });
    await db.priceRecord.create({ data: { contentId: target, priceType: 'paid', price: 200 } });
    await db.priceRecord.create({ data: { contentId: target, priceType: 'list', price: 300 } });
    const list = await db.contentList.create({ data: { userId: TEST_USER_ID, name: 'L' } });
    const listedAt = new Date('2021-05-05T00:00:00Z');
    await db.contentListItem.create({
      data: { listId: list.id, contentId: main, createdAt: listedAt }
    });
    await db.viewSession.create({
      data: {
        userId: TEST_USER_ID,
        contentId: main,
        rootContentId: main,
        contentTypeId: 'manga',
        startedAt: d1,
        endedAt: d1,
        activeMs: 1,
        unitKind: 'page'
      }
    });
    await db.contentDiffGroupMember.create({
      data: { rootContentId: main, contentId: main, groupNo: 0, fileIndex: 0, entryIndex: 0 }
    });

    const r = await applyPromote(db, dataDir, target);
    expect(r).toMatchObject({ mainId: target, previousMainId: main, failedArticleIds: [] });

    // 交換される単値
    const nm = await get(target);
    const om = await get(main);
    expect(nm).toMatchObject({
      title: 'ほんたい',
      externalId: 'X1',
      score: 5,
      parentContentId: null,
      maturityRatingId: 'r-adult',
      diffGroupVersion: 2
    });
    expect(nm.createdAt).toEqual(d1);
    expect(nm.diffGroupsEditedAt).toEqual(d1);
    expect(om).toMatchObject({
      title: '差分',
      externalId: 'X2',
      score: 1,
      parentContentId: target,
      diffGroupVersion: null
    });
    expect(om.createdAt).toEqual(d2);
    // 残すもの: サムネイル・パス・形式、ラベル（旧本体は空だったので旧題名）
    expect(nm.thumbnailPath).toBe('thumb-target.webp');
    expect(om.thumbnailPath).toBe('thumb-main.webp');
    expect(nm.label).toBe('表紙違い');
    expect(om.label).toBe('ほんたい');
    // 兄弟（論理削除を含む）は新本体の子へ
    expect((await get(sib)).parentContentId).toBe(target);
    expect((await get(sibDeleted)).parentContentId).toBe(target);

    // 購入情報・タグ・価格記録・マイリストの交換
    expect(
      (await db.contentPurchase.findUniqueOrThrow({ where: { contentId: target } })).publisherId
    ).toBe(pub1.id);
    expect(
      (await db.contentPurchase.findUniqueOrThrow({ where: { contentId: main } })).publisherId
    ).toBe(pub2.id);
    expect(await db.contentTagAssignment.count({ where: { contentId: target } })).toBe(1);
    expect(await db.contentTagAssignment.count({ where: { contentId: main } })).toBe(0);
    expect(await db.priceRecord.count({ where: { contentId: target } })).toBe(1);
    expect(await db.priceRecord.count({ where: { contentId: main } })).toBe(2);
    const item = await db.contentListItem.findUniqueOrThrow({
      where: { listId_contentId: { listId: list.id, contentId: target } }
    });
    expect(item.createdAt).toEqual(listedAt);
    expect(await db.contentListItem.count({ where: { contentId: main } })).toBe(0);

    // 視聴履歴と差分グループの代表
    expect((await db.viewSession.findFirstOrThrow()).rootContentId).toBe(target);
    expect((await db.contentDiffGroupMember.findFirstOrThrow()).rootContentId).toBe(target);
  });

  it('R3: tx 内の title 更新でも検索用の照合キー（titleKey）が埋まる', async () => {
    const main = await make('ほんたい');
    const target = await make('ヘンケイ', { parentContentId: main });
    await applyPromote(db, dataDir, target);
    const rows = await db.$queryRaw<{ id: number; title_key: string | null }[]>`
      SELECT id, title_key FROM contents WHERE id IN (${main}, ${target})`;
    const keyOf = (id: number) => rows.find((x) => x.id === id)?.title_key;
    expect(keyOf(main)).toBe(toMatchKey('ヘンケイ'));
    expect(keyOf(target)).toBe(toMatchKey('ほんたい'));
  });

  it('紹介文は参照を張り替えて交換する', async () => {
    const main = await make('m', { description: '![a](ta:page/1)' });
    const target = await make('t', { parentContentId: main, description: 'plain' });
    await applyPromote(db, dataDir, target);
    const rows = await db.content.findMany({
      where: { id: { in: [main, target] } },
      select: { id: true, description: true }
    });
    const desc = (id: number) => rows.find((x) => x.id === id)?.description;
    expect(desc(target)).toBe(`![a](ta:content/${main}/page/1)`);
    expect(desc(main)).toBe('plain');
  });

  it('兄弟の紹介文は交換せずその行のまま張り替わり、もう一度入れ替えると元へ戻る', async () => {
    const main = await make('m');
    const target = await make('t', { parentContentId: main });
    const sib = await make('s', { parentContentId: main, description: '![a](ta:page/1)' });
    const sibDeleted = await make('d', {
      parentContentId: main,
      description: '![a](ta:page/2)',
      deletedAt: new Date()
    });
    const descOf = async (id: number) =>
      (await db.content.findUniqueOrThrow({ where: { id }, select: { description: true } }))
        .description;
    await applyPromote(db, dataDir, target);
    expect(await descOf(sib)).toBe(`![a](ta:content/${main}/page/1)`);
    expect(await descOf(sibDeleted)).toBe(`![a](ta:content/${main}/page/2)`);
    await applyPromote(db, dataDir, main);
    expect(await descOf(sib)).toBe('![a](ta:page/1)');
    expect(await descOf(sibDeleted)).toBe('![a](ta:page/2)');
  });

  it('2 回（役割を逆にして）行うと単値と親子が元へ戻る', async () => {
    const platform = await db.platform.findUniqueOrThrow({ where: { name: 'P1' } });
    const main = await make('m', { platformId: platform.id, externalId: 'A', score: 3 });
    const target = await make('t', {
      parentContentId: main,
      platformId: platform.id,
      externalId: 'B',
      score: 1
    });
    const sib = await make('s', { parentContentId: main });
    await applyPromote(db, dataDir, target);
    await applyPromote(db, dataDir, main);
    expect(await get(main)).toMatchObject({
      title: 'm',
      externalId: 'A',
      score: 3,
      parentContentId: null
    });
    expect(await get(target)).toMatchObject({
      title: 't',
      externalId: 'B',
      score: 1,
      parentContentId: main
    });
    expect((await get(sib)).parentContentId).toBe(main);
  });

  it('既に本体なら弾かれ、何も書き換わらない', async () => {
    const main = await make('m');
    await expect(applyPromote(db, dataDir, main)).rejects.toMatchObject({ status: 400 });
    expect((await get(main)).title).toBe('m');
  });
});

describe('applyPromote と記事', () => {
  it('子の記事の本文の参照を張り替え、視聴制限を新本体にそろえる', async () => {
    const main = await make('m', { maturityRatingId: 'r-adult' });
    const target = await make('t', { parentContentId: main });
    const article = await makeArticle(
      'a',
      '![x](ta:page/1) ![y](ta:content/' + target + '/file/0)',
      {
        parentContentId: main,
        maturityRatingId: 'r-all'
      }
    );
    const r = await applyPromote(db, dataDir, target);
    expect(r.rewrittenArticles).toBe(1);
    expect(await bodyOf(article)).toBe(`![x](ta:content/${main}/page/1) ![y](ta:file/0)`);
    expect((await get(article)).maturityRatingId).toBe('r-adult');
    // 親は新本体へ付け替わる
    expect((await get(article)).parentContentId).toBe(target);
  });

  it('2 回で本文が元へ戻る', async () => {
    const main = await make('m');
    const target = await make('t', { parentContentId: main });
    const original = '![x](ta:page/2) ![r](ta:removed/file/1) ![s](ta:content/999/page/1)';
    const article = await makeArticle('a', original, { parentContentId: main });
    await applyPromote(db, dataDir, target);
    expect(await bodyOf(article)).not.toBe(original);
    await applyPromote(db, dataDir, main);
    expect(await bodyOf(article)).toBe(original);
  });

  it('逆向き: 旧本体が記事のとき、その本文も張り替わり子になる', async () => {
    const main = await makeArticle('記事本体', '![x](ta:page/1)');
    const target = await make('差分', { parentContentId: main });
    const r = await applyPromote(db, dataDir, target);
    expect(r.rewrittenArticles).toBe(1);
    expect(await bodyOf(main)).toBe(`![x](ta:content/${main}/page/1)`);
    expect((await get(main)).parentContentId).toBe(target);
    expect((await get(main)).contentTypeId).toBe('article');
  });

  it('本文の書き換えに失敗した記事は failedArticleIds に入り、DB の入れ替えは成功のまま', async () => {
    const main = await make('m');
    const target = await make('t', { parentContentId: main });
    const bad = await makeArticle('bad', '![x](ta:page/1)', { parentContentId: main });
    const good = await makeArticle('good', '![x](ta:page/1)', { parentContentId: main });
    failure.ids.add(bad);
    const r = await applyPromote(db, dataDir, target);
    expect(r.failedArticleIds).toEqual([bad]);
    expect(r.rewrittenArticles).toBe(1);
    expect(await bodyOf(bad)).toBe('![x](ta:page/1)');
    expect(await bodyOf(good)).toBe(`![x](ta:content/${main}/page/1)`);
    expect((await get(target)).parentContentId).toBeNull();
  });
});
