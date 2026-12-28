// @vitest-environment node
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../../test/createTestApp';
import { HttpError } from '../HttpError';
import { resetArticleLocksForTest, withArticleLock } from './articleBodyFile';
import { createChildArticle, saveArticleBody, updateArticleBody } from './articleVariantService';

// content を無条件 deleteMany するため専用 numbered DB を使う
const db = createTestDb('test232.db');

let dataDir: string;
let mainSeq = 0;

async function makeContent(
  data: { title?: string; parentContentId?: number; contentTypeId?: string; path?: string } = {}
) {
  return db.content.create({
    data: { title: data.title ?? '親', contentTypeId: 'article', ...data }
  });
}

/** 本体の記事（.md あり）を DB とディスクに用意する */
async function makeMainWithFile(body: string) {
  const rel = `contents/other/main${++mainSeq}`;
  const main = await makeContent({ title: '本体', path: rel });
  const dir = path.join(dataDir, rel);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'article.md'), body, 'utf8');
  await db.contentFile.create({
    data: { contentId: main.id, fileIndex: 0, fileName: 'article.md' }
  });
  return main;
}

/** 記事の .md をディスクから直接読む */
async function readBody(id: number): Promise<string> {
  const row = await db.content.findUniqueOrThrow({ where: { id } });
  return fs.readFile(path.join(dataDir, row.path!, 'article.md'), 'utf8');
}

async function clean() {
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
}

beforeEach(async () => {
  resetArticleLocksForTest();
  mainSeq = 0;
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'article-svc-'));
  await db.contentType.upsert({
    where: { id: 'article' },
    create: { id: 'article', name: '記事' },
    update: {}
  });
  await clean();
});

afterEach(async () => {
  await fs.rm(dataDir, { recursive: true, force: true });
});

afterAll(async () => {
  await clean();
  await db.$disconnect();
});

async function status(p: Promise<unknown>): Promise<number | null> {
  try {
    await p;
    return null;
  } catch (e) {
    return e instanceof HttpError ? e.status : -1;
  }
}

describe('createChildArticle', () => {
  it('親の題名・成熟度で子の行と .md と ContentFile を作る', async () => {
    const parent = await makeContent({ title: '親の題名' });
    const { id } = await createChildArticle(db, dataDir, parent.id, {
      body: '# 本文\r\n日本語\n',
      label: '第1話',
      url: 'https://example.com/1',
      releaseDate: new Date('2026-01-02T00:00:00Z'),
      releasedAt: new Date('2026-01-02T03:04:05Z'),
      collectedId: null
    });
    const row = await db.content.findUniqueOrThrow({
      where: { id },
      include: { contentFiles: true }
    });
    expect(row).toMatchObject({
      title: '親の題名',
      parentContentId: parent.id,
      contentTypeId: 'article',
      label: '第1話',
      url: 'https://example.com/1'
    });
    expect(row.releaseDate?.toISOString()).toBe('2026-01-02T00:00:00.000Z');
    expect(row.releasedAt?.toISOString()).toBe('2026-01-02T03:04:05.000Z');
    expect(row.contentFiles).toHaveLength(1);
    expect(row.contentFiles[0]).toMatchObject({
      fileIndex: 0,
      fileName: 'article.md',
      length: null
    });
    expect(row.contentFiles[0].fileSize).toBe(BigInt(Buffer.byteLength('# 本文\r\n日本語\n')));
    expect(await readBody(id)).toBe('# 本文\r\n日本語\n');
  });

  it('空のラベル・URL は null になる', async () => {
    const parent = await makeContent();
    const { id } = await createChildArticle(db, dataDir, parent.id, {
      body: '',
      label: '',
      url: ''
    });
    expect(await db.content.findUniqueOrThrow({ where: { id } })).toMatchObject({
      label: null,
      url: null
    });
  });

  it('親が子なら 400、無ければ 404', async () => {
    const parent = await makeContent();
    const child = await createChildArticle(db, dataDir, parent.id, { body: 'x' });
    expect(await status(createChildArticle(db, dataDir, child.id, { body: 'y' }))).toBe(400);
    expect(await status(createChildArticle(db, dataDir, 999999, { body: 'y' }))).toBe(404);
  });

  it('途中で失敗したら行が残らない', async () => {
    const parent = await makeContent();
    // dataDir/contents をファイルにして mkdir を失敗させる
    await fs.writeFile(path.join(dataDir, 'contents'), 'not a dir');
    await expect(createChildArticle(db, dataDir, parent.id, { body: 'x' })).rejects.toThrow();
    expect(await db.content.count({ where: { parentContentId: parent.id } })).toBe(0);
  });
});

describe('saveArticleBody', () => {
  it('子の本文を上書きし fileSize が追従する', async () => {
    const parent = await makeContent();
    const { id } = await createChildArticle(db, dataDir, parent.id, { body: 'abc' });
    await saveArticleBody(db, dataDir, id, 'あ');
    expect(await readBody(id)).toBe('あ');
    const file = await db.contentFile.findFirstOrThrow({ where: { contentId: id } });
    expect(file.fileSize).toBe(3n);
  });

  it('.md の無い本体は path と ContentFile と .md を作る', async () => {
    const main = await makeContent({ title: '本体' });
    await saveArticleBody(db, dataDir, main.id, '本文');
    const row = await db.content.findUniqueOrThrow({
      where: { id: main.id },
      include: { contentFiles: true }
    });
    expect(row.path).toBe(`contents/${main.id}`);
    expect(row.contentFiles[0]).toMatchObject({ fileIndex: 0, fileName: 'article.md' });
    expect(await readBody(main.id)).toBe('本文');
  });

  it('空の本文でも .md を作る', async () => {
    const main = await makeContent();
    await saveArticleBody(db, dataDir, main.id, '');
    expect(await readBody(main.id)).toBe('');
  });

  it('本文が同じなら書かず mtime も updatedAt も動かさない', async () => {
    const main = await makeMainWithFile('same');
    const p = path.join(dataDir, 'contents/other/main1/article.md');
    const old = new Date('2020-01-01T00:00:00Z');
    await fs.utimes(p, old, old);
    const before = await db.content.findUniqueOrThrow({ where: { id: main.id } });
    await saveArticleBody(db, dataDir, main.id, 'same');
    expect((await fs.stat(p)).mtimeMs).toBe(old.getTime());
    const after = await db.content.findUniqueOrThrow({ where: { id: main.id } });
    expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime());
  });

  it('記事でない・無い・削除済みは 404', async () => {
    await db.contentType.upsert({
      where: { id: 'novel' },
      create: { id: 'novel', name: '小説' },
      update: {}
    });
    const other = await makeContent({ contentTypeId: 'novel' });
    expect(await status(saveArticleBody(db, dataDir, other.id, 'x'))).toBe(404);
    expect(await status(saveArticleBody(db, dataDir, 999999, 'x'))).toBe(404);
    const gone = await makeContent();
    await db.content.update({ where: { id: gone.id }, data: { deletedAt: new Date() } });
    expect(await status(saveArticleBody(db, dataDir, gone.id, 'x'))).toBe(404);
  });

  it('.html の行は 400 で実体を触らない', async () => {
    const main = await makeContent({ path: 'contents/other/h' });
    const dir = path.join(dataDir, 'contents/other/h');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'a.html'), '<p>x</p>');
    await db.contentFile.create({ data: { contentId: main.id, fileIndex: 0, fileName: 'a.html' } });
    expect(await status(saveArticleBody(db, dataDir, main.id, 'x'))).toBe(400);
    expect(await updateArticleBody(db, dataDir, main.id, () => 'changed')).toBe(false);
    expect(await fs.readFile(path.join(dir, 'a.html'), 'utf8')).toBe('<p>x</p>');
  });
});

describe('updateArticleBody', () => {
  it('変わった時だけ書き true を返す。.md が無ければ false', async () => {
    const main = await makeMainWithFile('abc');
    expect(await updateArticleBody(db, dataDir, main.id, (b) => b + 'd')).toBe(true);
    expect(await readBody(main.id)).toBe('abcd');
    const file = await db.contentFile.findFirstOrThrow({ where: { contentId: main.id } });
    expect(file.fileSize).toBe(4n);
    const none = await makeContent();
    expect(await updateArticleBody(db, dataDir, none.id, (b) => b + 'x')).toBe(false);
  });

  it('同じ本文を返したら書かず mtime が動かない', async () => {
    const main = await makeMainWithFile('same');
    const p = path.join(dataDir, 'contents/other/main1/article.md');
    const old = new Date('2020-01-01T00:00:00Z');
    await fs.utimes(p, old, old);
    expect(await updateArticleBody(db, dataDir, main.id, (b) => b)).toBe(false);
    expect((await fs.stat(p)).mtimeMs).toBe(old.getTime());
  });

  it('ロックが空くまで transform は走らず、同時 2 件が取りこぼさない', async () => {
    const main = await makeMainWithFile('');
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const held = withArticleLock(main.id, () => gate);
    let called = 0;
    const a = updateArticleBody(db, dataDir, main.id, (b) => {
      called++;
      return b + 'A';
    });
    const b = updateArticleBody(db, dataDir, main.id, (body) => {
      called++;
      return body + 'B';
    });
    await new Promise<void>((r) => setImmediate(r));
    expect(called).toBe(0);
    release();
    await Promise.all([held, a, b]);
    expect(called).toBe(2);
    expect(await readBody(main.id)).toBe('AB');
  });
});
