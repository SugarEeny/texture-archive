// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import * as fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../../test/createTestApp';
import { applyMerge } from './applyMerge';
import { previewMerge } from './previewMerge';

const failure = vi.hoisted(() => ({ createChild: false }));
vi.mock('../contentArticle/articleVariantService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../contentArticle/articleVariantService')>();
  return {
    ...actual,
    createChildArticle: (...args: Parameters<typeof actual.createChildArticle>) => {
      if (failure.createChild) throw new Error('boom');
      return actual.createChildArticle(...args);
    }
  };
});

// content を無条件 deleteMany するため専用 numbered DB を使う
const db = createTestDb('test233.db');
let dataDir: string;
let seq = 0;

async function makeWork(
  name: string,
  over: Record<string, unknown> = {},
  contentTypeId = 'manga'
): Promise<number> {
  const rel = `contents/other/${name}${++seq}`;
  const c = await db.content.create({ data: { title: name, contentTypeId, path: rel, ...over } });
  fs.mkdirSync(path.join(dataDir, rel), { recursive: true });
  return c.id;
}

/** 記事（.md あり）を作る。parentContentId を渡せば子 */
async function makeArticle(
  name: string,
  body: string,
  over: Record<string, unknown> = {}
): Promise<number> {
  const id = await makeWork(name, over, 'article');
  const row = await db.content.findUniqueOrThrow({ where: { id } });
  fs.writeFileSync(path.join(dataDir, row.path!, 'article.md'), body, 'utf8');
  await db.contentFile.create({ data: { contentId: id, fileIndex: 0, fileName: 'article.md' } });
  return id;
}

const bodyOf = async (id: number): Promise<string> => {
  const row = await db.content.findUniqueOrThrow({ where: { id } });
  return fs.readFileSync(path.join(dataDir, row.path!, 'article.md'), 'utf8');
};

const adopt = {};

beforeEach(async () => {
  failure.createChild = false;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-merge-art-'));
  await db.viewSession.deleteMany();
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
});
afterEach(() => fs.rmSync(dataDir, { recursive: true, force: true }));
afterAll(async () => {
  await db.$disconnect();
});

describe('applyMerge と記事', () => {
  it('消える側の子の記事は残す側へ移り、本文が読める', async () => {
    const keep = await makeWork('k');
    const drop = await makeWork('d');
    const art = await makeArticle('a', '本文', { parentContentId: drop });
    await applyMerge(db, dataDir, { keepId: keep, dropId: drop, adopt });
    expect((await db.content.findUniqueOrThrow({ where: { id: art } })).parentContentId).toBe(keep);
    expect(await bodyOf(art)).toBe('本文');
  });

  it('他の形式のバリアントは今までどおり消える', async () => {
    const keep = await makeWork('k');
    const drop = await makeWork('d');
    const variant = await makeWork('v', { parentContentId: drop });
    await applyMerge(db, dataDir, { keepId: keep, dropId: drop, adopt });
    expect(await db.content.findUnique({ where: { id: variant } })).toBeNull();
  });

  it('残す側が子でも、記事はその本体に付く', async () => {
    const main = await makeWork('m');
    const keepChild = await makeWork('kc', { parentContentId: main });
    const drop = await makeWork('d');
    const art = await makeArticle('a', 'x', { parentContentId: drop });
    await applyMerge(db, dataDir, { keepId: keepChild, dropId: drop, adopt });
    expect((await db.content.findUniqueOrThrow({ where: { id: art } })).parentContentId).toBe(main);
  });

  it('消える側の本体が記事なら、残す側の子になり本文・URL・日付が残る', async () => {
    const keep = await makeWork('k');
    const drop = await makeArticle('d', '# 本体の記事\n', {
      url: 'https://example.com/a',
      label: 'L',
      releaseDate: new Date('2026-02-03T00:00:00Z'),
      releasedAt: new Date('2026-02-03T04:05:06Z')
    });
    await applyMerge(db, dataDir, { keepId: keep, dropId: drop, adopt });
    const kids = await db.content.findMany({ where: { parentContentId: keep } });
    expect(kids).toHaveLength(1);
    expect(kids[0]).toMatchObject({
      contentTypeId: 'article',
      url: 'https://example.com/a',
      label: 'L'
    });
    expect(kids[0].releasedAt?.toISOString()).toBe('2026-02-03T04:05:06.000Z');
    expect(kids[0].releaseDate?.toISOString()).toBe('2026-02-03T00:00:00.000Z');
    expect(await bodyOf(kids[0].id)).toBe('# 本体の記事\n');
    expect(await db.content.findUnique({ where: { id: drop } })).toBeNull();
  });

  it('作り直しに失敗しても統合は成功し、.md は残る', async () => {
    const keep = await makeWork('k');
    const drop = await makeArticle('d', '失いたくない');
    const dropDir = path.join(
      dataDir,
      (await db.content.findUniqueOrThrow({ where: { id: drop } })).path!
    );
    failure.createChild = true;
    await applyMerge(db, dataDir, { keepId: keep, dropId: drop, adopt });
    expect(await db.content.findUnique({ where: { id: drop } })).toBeNull();
    expect(fs.readFileSync(path.join(dropDir, 'article.md'), 'utf8')).toBe('失いたくない');
  });

  it('移した記事の視聴制限は統合後の本体にそろう（scalars の採用も含む）', async () => {
    const keep = await makeWork('k', { maturityRatingId: 'r-all' });
    const drop = await makeWork('d', { maturityRatingId: 'r-adult' });
    const art = await makeArticle('a', 'x', { parentContentId: drop, maturityRatingId: 'r-all' });
    await applyMerge(db, dataDir, {
      keepId: keep,
      dropId: drop,
      adopt: { maturityRatingId: 'drop' }
    });
    expect((await db.content.findUniqueOrThrow({ where: { id: keep } })).maturityRatingId).toBe(
      'r-adult'
    );
    expect((await db.content.findUniqueOrThrow({ where: { id: art } })).maturityRatingId).toBe(
      'r-adult'
    );
  });
});

describe('previewMerge の記事の件数', () => {
  it('消える側の子の記事の数を数える', async () => {
    const keep = await makeWork('k');
    const drop = await makeWork('d');
    await makeArticle('a1', 'x', { parentContentId: drop });
    await makeArticle('a2', 'y', { parentContentId: drop });
    await makeArticle('other', 'z', { parentContentId: keep });
    const preview = await previewMerge(db, { keepId: keep, dropId: drop });
    expect(preview.counts.articles).toBe(2);
  });

  it('消える側の本体が記事で .md を持てば、子の記事に加えて 1 件', async () => {
    const keep = await makeWork('k');
    const drop = await makeArticle('d', '本体の本文');
    await makeArticle('a1', 'x', { parentContentId: drop });
    const preview = await previewMerge(db, { keepId: keep, dropId: drop });
    expect(preview.counts.articles).toBe(2);
  });

  it('記事が無ければ 0', async () => {
    const keep = await makeWork('k');
    const drop = await makeWork('d');
    const preview = await previewMerge(db, { keepId: keep, dropId: drop });
    expect(preview.counts.articles).toBe(0);
  });
});
