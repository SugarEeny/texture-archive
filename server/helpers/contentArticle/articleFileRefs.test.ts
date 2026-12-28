// @vitest-environment node
/**
 * 記事ファイル（Content + .md）も、参照の書き換え 3 経路（pending の解決 / 作り直しの追従 /
 * 採録の参照の解決）の対象になることの結合テスト。短い形 `ta:page/N` は子の記事でも家族の本体を指す。
 * Content を deleteMany するため専用 numbered DB（test236）を使う。
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../../test/createTestApp';
import { buildRebuildLayout } from '../slotRebuild';
import { createChildArticle, saveArticleBody } from './articleVariantService';
import { rewriteCollectedArticlesRefs } from './collectedArticleRefs';
import { followRebuiltRefs, type RebuildSnapshot } from './followRebuiltRefs';
import { rewritePendingArticleRefs } from './pendingArticleRefs';
import { formatPendingRef } from './pendingRefs';

const db = createTestDb('test236.db');
let dataDir: string;

const pending = (slotKey: string, fileName: string) =>
  formatPendingRef({ slotKey, fileName, target: { kind: 'file' } });

/** 画像作品（ContentFile a/b/c.png。実体は読まない）。parent を渡せばバリアント */
async function makeImageWork(parentContentId?: number) {
  const c = await db.content.create({
    data: {
      title: '画像',
      contentTypeId: 'image',
      path: `contents/other/img${Math.random().toString(36).slice(2)}`,
      parentContentId
    }
  });
  await db.contentFile.createMany({
    data: ['a.png', 'b.png', 'c.png'].map((fileName, fileIndex) => ({
      contentId: c.id,
      fileIndex,
      fileName
    }))
  });
  return c.id;
}

/** 本体の記事（.md）。作品が記事であるときの本体 */
async function makeMainArticle(body: string) {
  const main = await db.content.create({ data: { title: '記事の本体', contentTypeId: 'article' } });
  await saveArticleBody(db, dataDir, main.id, body);
  return main.id;
}

async function readMd(id: number): Promise<string> {
  const row = await db.content.findUniqueOrThrow({ where: { id } });
  return fs.readFile(path.join(dataDir, row.path!, 'article.md'), 'utf8');
}

async function clean() {
  await db.collectedFileSet.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  await db.platform.deleteMany();
}

beforeEach(async () => {
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'article-file-refs-'));
  await clean();
  for (const [id, name] of [
    ['image', '画像'],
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

describe('ta:pending の解決', () => {
  it('作品が本体のとき、子の .md は本体のスロットなら ta:page/N、バリアントのスロットなら ta:content/<id>/page/N', async () => {
    const main = await makeImageWork();
    const variant = await makeImageWork(main);
    const child = await createChildArticle(db, dataDir, main, {
      body: `![](${pending('main', 'b.png')}) ![](${pending('v1', 'c.png')})`
    });

    const changed = await rewritePendingArticleRefs(db, dataDir, main, [
      { slotKey: 'main', contentId: main },
      { slotKey: 'v1', contentId: variant }
    ]);

    expect(changed).toBe(1);
    expect(await readMd(child.id)).toBe(`![](ta:page/2) ![](ta:content/${variant}/page/3)`);
  });

  it('本体自身が記事のときも、本体の .md と子の .md が同じ規則で書き換わる', async () => {
    const mainArticle = await makeMainArticle(`![](${pending('v1', 'a.png')})`);
    const variant = await makeImageWork(mainArticle);
    const child = await createChildArticle(db, dataDir, mainArticle, {
      body: `![](${pending('v1', 'b.png')})`
    });
    const changed = await rewritePendingArticleRefs(db, dataDir, mainArticle, [
      { slotKey: 'v1', contentId: variant }
    ]);
    expect(changed).toBe(2);
    expect(await readMd(mainArticle)).toBe(`![](ta:content/${variant}/page/1)`);
    expect(await readMd(child.id)).toBe(`![](ta:content/${variant}/page/2)`);
  });

  it('別の家族の .md は読まれず変わらない', async () => {
    const main = await makeImageWork();
    const otherMain = await makeImageWork();
    const other = await createChildArticle(db, dataDir, otherMain, {
      body: `![](${pending('main', 'b.png')})`
    });
    await rewritePendingArticleRefs(db, dataDir, main, [{ slotKey: 'main', contentId: main }]);
    expect(await readMd(other.id)).toBe(`![](${pending('main', 'b.png')})`);
  });
});

describe('作り直しの追従', () => {
  const snapshot = (contentId: number): RebuildSnapshot => ({
    contentId,
    mode: 'files',
    contentTypeId: 'image',
    files: [
      { fileIndex: 0, fileName: 'a.png' },
      { fileIndex: 1, fileName: 'b.png' },
      { fileIndex: 2, fileName: 'c.png' }
    ],
    cbzNames: [],
    cbzFileName: ''
  });
  /** b.png を外し、a と c を残す: 旧 2 → 消える・旧 3 → 2 */
  const layoutDroppingB = (s: RebuildSnapshot) =>
    buildRebuildLayout(
      s.files,
      [
        { fileIndex: 0, entryName: null },
        { fileIndex: 2, entryName: null }
      ],
      [],
      'files',
      null
    );

  it('本体の作り直しで、家族の .md の ta:page/N と ta:content/<本体 id>/page/N が追従し、消えたページは ta:removed', async () => {
    const main = await makeImageWork();
    const child = await createChildArticle(db, dataDir, main, {
      body: `![](ta:page/2) ![](ta:page/3) ![](ta:content/${main}/page/3)`
    });
    const snap = snapshot(main);

    await followRebuiltRefs(db, dataDir, snap, layoutDroppingB(snap));

    expect(await readMd(child.id)).toBe(
      `![](ta:removed/page/2) ![](ta:page/2) ![](ta:content/${main}/page/2)`
    );
  });

  it('バリアントの作り直しでは ta:content/<バリアント id>/page/N だけが追従し、ta:page/N は動かない', async () => {
    const main = await makeImageWork();
    const variant = await makeImageWork(main);
    const child = await createChildArticle(db, dataDir, main, {
      body: `![](ta:page/3) ![](ta:content/${variant}/page/3) ![](ta:content/${main}/page/3)`
    });
    const snap = snapshot(variant);

    await followRebuiltRefs(db, dataDir, snap, layoutDroppingB(snap));

    expect(await readMd(child.id)).toBe(
      `![](ta:page/3) ![](ta:content/${variant}/page/2) ![](ta:content/${main}/page/3)`
    );
  });

  it('別の家族の .md は読まれず変わらない', async () => {
    const main = await makeImageWork();
    const otherMain = await makeImageWork();
    const other = await createChildArticle(db, dataDir, otherMain, {
      body: `![](ta:page/3) ![](ta:content/${main}/page/3)`
    });
    const snap = snapshot(main);
    await followRebuiltRefs(db, dataDir, snap, layoutDroppingB(snap));
    expect(await readMd(other.id)).toBe(`![](ta:page/3) ![](ta:content/${main}/page/3)`);
  });
});

describe('採録の参照の解決', () => {
  async function makeCollected() {
    const platform = await db.platform.create({ data: { name: 'テストプラットフォーム' } });
    return db.collectedMetadata.create({
      data: {
        platformId: platform.id,
        externalId: 'X1',
        url: 'https://example.com/x1',
        payload: '{}',
        moduleVersion: 1,
        collectedAt: new Date()
      }
    });
  }
  const setFor = (collectedId: number, importedContentId: number) =>
    db.collectedFileSet.create({
      data: {
        collectedId,
        state: 'complete',
        kind: 'images',
        manifest: '[]',
        fileCount: 3,
        totalBytes: 10,
        collectedAt: new Date(),
        importedAt: new Date(),
        importedContentId
      }
    });

  it('取り込み先が本体なら ta:page/n、バリアントなら ta:content/<id>/page/n になる', async () => {
    const main = await makeImageWork();
    const variant = await makeImageWork(main);
    const collected = await makeCollected();
    const child = await createChildArticle(db, dataDir, main, {
      body: '![](ta:images/2)',
      collectedId: collected.id
    });
    await setFor(collected.id, main);
    expect(await rewriteCollectedArticlesRefs(db, dataDir, collected.id)).toBe(1);
    expect(await readMd(child.id)).toBe('![](ta:page/2)');

    await db.collectedFileSet.deleteMany();
    const child2 = await createChildArticle(db, dataDir, main, {
      body: '![](ta:images/3)',
      collectedId: collected.id
    });
    await setFor(collected.id, variant);
    await rewriteCollectedArticlesRefs(db, dataDir, collected.id);
    expect(await readMd(child2.id)).toBe(`![](ta:content/${variant}/page/3)`);
  });

  it('別の採録・別の家族の .md は変わらない', async () => {
    const main = await makeImageWork();
    const collected = await makeCollected();
    const other = await createChildArticle(db, dataDir, await makeImageWork(), {
      body: '![](ta:images/1)'
    });
    await setFor(collected.id, main);
    expect(await rewriteCollectedArticlesRefs(db, dataDir, collected.id)).toBe(0);
    expect(await readMd(other.id)).toBe('![](ta:images/1)');
  });
});

describe('同時の本文の保存と書き換え', () => {
  it('ロックを通るので取りこぼさない', async () => {
    const main = await makeImageWork();
    const child = await createChildArticle(db, dataDir, main, {
      body: `![](${pending('main', 'b.png')})`
    });
    // 書き換えと保存を同時に走らせる。どちらの順でも、保存した文字と書き換え結果の両方が残る
    await Promise.all([
      rewritePendingArticleRefs(db, dataDir, main, [{ slotKey: 'main', contentId: main }]),
      saveArticleBody(db, dataDir, child.id, `![](${pending('main', 'b.png')}) 追記`)
    ]);
    await rewritePendingArticleRefs(db, dataDir, main, [{ slotKey: 'main', contentId: main }]);
    expect(await readMd(child.id)).toBe('![](ta:page/2) 追記');
  });
});
