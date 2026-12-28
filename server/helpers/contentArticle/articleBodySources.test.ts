// @vitest-environment node
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../../test/createTestApp';
import { createChildArticle, saveArticleBody } from './articleVariantService';
import {
  countRebuildCandidateSources,
  listRebuildCandidateSources,
  listSourcesByCollected,
  listSourcesContaining
} from './articleBodySources';

// content を無条件 deleteMany するため専用 numbered DB を使う
const db = createTestDb('test235.db');
let dataDir: string;

/** 記事が本体の作品（.md あり） */
async function makeMainArticle(body: string, title = '記事'): Promise<number> {
  const main = await db.content.create({ data: { title, contentTypeId: 'article' } });
  await saveArticleBody(db, dataDir, main.id, body);
  return main.id;
}

async function readMd(id: number): Promise<string> {
  const row = await db.content.findUniqueOrThrow({ where: { id } });
  return fs.readFile(path.join(dataDir, row.path!, 'article.md'), 'utf8');
}

async function clean() {
  await db.collectedMetadata.deleteMany();
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
}

beforeEach(async () => {
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'article-body-sources-'));
  await clean();
  for (const [id, name] of [
    ['manga', '漫画'],
    ['article', '記事']
  ] as const) {
    await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
  }
});
afterEach(async () => {
  await fs.rm(dataDir, { recursive: true, force: true });
});
afterAll(async () => {
  await clean();
  await db.$disconnect();
});

describe('ArticleBodySource.update（.md）', () => {
  it('変えたら書いて true、本文は読んだときの値を返す', async () => {
    const id = await makeMainArticle('abc');
    const [src] = await listSourcesContaining(db, dataDir, id, 'abc');
    expect(await src.read()).toBe('abc');
    expect(src.shortRefContentId).toBe(id);
    expect(await src.update((b) => b + 'd')).toBe(true);
    expect(await readMd(id)).toBe('abcd');
  });

  it('変換が同じ本文を返したら書かず false', async () => {
    const id = await makeMainArticle('same');
    const [src] = await listRebuildCandidateSources(db, dataDir, id);
    expect(await src.update((b) => b)).toBe(false);
    expect(await readMd(id)).toBe('same');
  });

  it('取得後に人が保存していても、その保存を消さず最新の本文へ変換をかける', async () => {
    const id = await makeMainArticle('old');
    const [src] = await listRebuildCandidateSources(db, dataDir, id);
    await saveArticleBody(db, dataDir, id, 'human edit');
    expect(await src.update((b) => `${b}+machine`)).toBe(true);
    expect(await readMd(id)).toBe('human edit+machine');
  });
});

describe('取得関数', () => {
  it('印を含む記事だけ・その家族のものだけ返す。子の短い形は本体を指す', async () => {
    const main = await makeMainArticle('x ta:pending/k/1');
    const child = await createChildArticle(db, dataDir, main, { body: 'y ta:pending/k/2' });
    await createChildArticle(db, dataDir, main, { body: 'no mark' });
    const other = await makeMainArticle('ta:pending/k/1', '別');
    const list = await listSourcesContaining(db, dataDir, main, 'ta:pending/');
    expect(list.map((s) => s.id)).toEqual([main, child.id]);
    expect(list.map((s) => s.shortRefContentId)).toEqual([main, main]);
    expect(list.map((s) => s.id)).not.toContain(other);
    expect(await list[1].read()).toBe('y ta:pending/k/2');
  });

  it('作り直しの候補は家族の .md 全部（子から引いても本体の家族）。別の家族は含めない', async () => {
    const main = await makeMainArticle('![](ta:page/1)');
    const child = await createChildArticle(db, dataDir, main, { body: 'plain' });
    await makeMainArticle('![](ta:page/1)', '別');
    const list = await listRebuildCandidateSources(db, dataDir, main);
    expect(list.map((s) => s.id)).toEqual([main, child.id]);
    expect(await countRebuildCandidateSources(db, main)).toBe(2);
    expect((await listRebuildCandidateSources(db, dataDir, child.id)).map((s) => s.id)).toEqual([
      main,
      child.id
    ]);
  });

  it('記事でない作品や .md の無い行は候補にならない', async () => {
    const manga = await db.content.create({ data: { title: 'm', contentTypeId: 'manga' } });
    expect(await listRebuildCandidateSources(db, dataDir, manga.id)).toEqual([]);
    expect(await countRebuildCandidateSources(db, manga.id)).toBe(0);
    const noFile = await db.content.create({ data: { title: 'n', contentTypeId: 'article' } });
    expect(await listRebuildCandidateSources(db, dataDir, noFile.id)).toEqual([]);
  });

  it('採録 id 単位で返す', async () => {
    const platform = await db.platform.upsert({
      where: { name: 'テストプラットフォーム' },
      create: { name: 'テストプラットフォーム' },
      update: {}
    });
    const collected = await db.collectedMetadata.create({
      data: {
        platformId: platform.id,
        externalId: 'X1',
        url: 'https://example.com/x1',
        payload: '{}',
        moduleVersion: 1,
        collectedAt: new Date()
      }
    });
    const main = await makeMainArticle('d');
    const child = await createChildArticle(db, dataDir, main, {
      body: 'c',
      collectedId: collected.id
    });
    const list = await listSourcesByCollected(db, dataDir, collected.id);
    expect(list.map((s) => s.id)).toEqual([child.id]);
    expect(list[0].collectedId).toBe(collected.id);
    expect(await listSourcesByCollected(db, dataDir, 999999)).toEqual([]);
  });
});
