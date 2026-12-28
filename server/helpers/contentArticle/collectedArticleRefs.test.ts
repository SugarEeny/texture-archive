// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'path';
import { createDb } from '../prismaClient';
import { createChildArticle, saveArticleBody } from './articleVariantService';
import { rewriteCollectedArticlesRefs } from './collectedArticleRefs';

// platform / content / collectedMetadata を deleteMany するため専用 numbered DB を使う
const db = createDb(`file:${path.resolve(__dirname, '../../../prisma/test183.db')}`);

let dataDir = '';
let contentId = 0;
let otherContentId = 0;
let collectedId = 0;

const BODY = '![一枚目](ta:images/1)\n\n![二枚目](ta:images/2)\n\n![範囲外](ta:images/3)';

async function clean() {
  await db.contentFile.deleteMany();
  await db.collectedFileSet.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.content.deleteMany();
  await db.platform.deleteMany();
}

/** 束。既定は「この作品へ取り込み済みの images 2 枚」 */
async function makeSet(over: Record<string, unknown> = {}) {
  return db.collectedFileSet.create({
    data: {
      collectedId,
      state: 'complete',
      kind: 'images',
      manifest: '[]',
      fileCount: 2,
      totalBytes: 10,
      collectedAt: new Date(),
      importedAt: new Date(),
      importedContentId: contentId,
      ...over
    }
  });
}

/** 作品（contentId）の子の記事（.md）。採録は既定でこの採録 */
async function makeArticle(body = BODY, over: { collectedId?: number | null } = {}) {
  return createChildArticle(db, dataDir, contentId, {
    body,
    collectedId: over.collectedId === undefined ? collectedId : over.collectedId
  });
}

const bodyOf = async (id: number) => {
  const row = await db.content.findUniqueOrThrow({ where: { id } });
  return fs.readFile(path.join(dataDir, row.path!, 'article.md'), 'utf8');
};

/** この採録の記事を書き換え、1 件でも書き換えたら true */
const rewrite = async () => (await rewriteCollectedArticlesRefs(db, dataDir, collectedId)) > 0;

beforeEach(async () => {
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'collected-article-refs-'));
  await clean();
  for (const [id, name] of [
    ['manga', '漫画'],
    ['article', '記事']
  ] as const) {
    await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
  }
  const [a, b] = await Promise.all([
    db.content.create({ data: { title: '作品', contentTypeId: 'manga' } }),
    db.content.create({ data: { title: '別の作品', contentTypeId: 'manga' } })
  ]);
  contentId = a.id;
  otherContentId = b.id;
  const platform = await db.platform.create({ data: { name: 'テストプラットフォーム' } });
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
  collectedId = collected.id;
});

afterEach(async () => {
  await fs.rm(dataDir, { recursive: true, force: true });
});

afterAll(async () => {
  await clean();
  await db.$disconnect();
});

describe('rewriteCollectedArticlesRefs（1 件）', () => {
  it('取り込み済み・同じ作品の束なら、範囲内の参照だけ ta:page/n に書き換わる', async () => {
    await makeSet();
    const article = await makeArticle();

    expect(await rewrite()).toBe(true);

    expect(await bodyOf(article.id)).toBe(
      '![一枚目](ta:page/1)\n\n![二枚目](ta:page/2)\n\n![範囲外](ta:images/3)'
    );
  });

  it('未取り込みの束ではそのまま', async () => {
    await makeSet({ importedAt: null, importedContentId: null });
    const article = await makeArticle();

    expect(await rewrite()).toBe(false);
    expect(await bodyOf(article.id)).toBe(BODY);
  });

  it('別の作品へ取り込まれた束ではそのまま', async () => {
    await makeSet({ importedContentId: otherContentId });
    const article = await makeArticle();

    expect(await rewrite()).toBe(false);
    expect(await bodyOf(article.id)).toBe(BODY);
  });

  it('images 以外の束・参照は書き換えない', async () => {
    await makeSet({ kind: 'text' });
    const article = await makeArticle();
    expect(await rewrite()).toBe(false);
    expect(await bodyOf(article.id)).toBe(BODY);

    await db.collectedFileSet.deleteMany();
    await db.content.delete({ where: { id: article.id } });
    await makeSet();
    const audio = await makeArticle('[音](ta:audio/1)');
    expect(await rewrite()).toBe(false);
    expect(await bodyOf(audio.id)).toBe('[音](ta:audio/1)');
  });

  it('採録の無い記事は何もしない', async () => {
    await makeSet();
    const article = await makeArticle(BODY, { collectedId: null });
    expect(await rewrite()).toBe(false);
    expect(await bodyOf(article.id)).toBe(BODY);
  });

  it('2 回呼んでも同じ（2 回目は書かない）', async () => {
    await makeSet();
    const article = await makeArticle();

    expect(await rewrite()).toBe(true);
    const once = await bodyOf(article.id);
    expect(await rewrite()).toBe(false);
    expect(await bodyOf(article.id)).toBe(once);
  });

  it('取得した後に人が保存しても、その編集を失わず最新の本文へ書き換えをかける', async () => {
    await makeSet();
    const article = await makeArticle();
    await saveArticleBody(db, dataDir, article.id, '人が書き直した本文 ![](ta:images/1)');

    expect(await rewrite()).toBe(true);
    expect(await bodyOf(article.id)).toBe('人が書き直した本文 ![](ta:page/1)');
  });
});

describe('rewriteCollectedArticlesRefs（件数）', () => {
  it('その採録の記事を全部書き換え、件数を返す', async () => {
    await makeSet();
    const a = await makeArticle('![](ta:images/1)');
    const b = await makeArticle('![](ta:images/2)');
    const none = await makeArticle('参照なし');

    expect(await rewriteCollectedArticlesRefs(db, dataDir, collectedId)).toBe(2);

    expect(await bodyOf(a.id)).toBe('![](ta:page/1)');
    expect(await bodyOf(b.id)).toBe('![](ta:page/2)');
    expect(await bodyOf(none.id)).toBe('参照なし');
  });
});

describe('音声・動画・その他と家族の作品（kind ごとの書き換え）', () => {
  const addFiles = (id: number, names: (string | null)[]) =>
    db.contentFile.createMany({
      data: names.map((fileName, fileIndex) => ({ contentId: id, fileIndex, fileName }))
    });

  it('音声: トラック番号で並び替わっていても、保存名の位置の作品ファイルの fileIndex を指す', async () => {
    await makeSet({ kind: 'audio', fileCount: 3 });
    // 取り込み時にトラック順へ並び替わった: 0002.mp3 が fileIndex 0、0003.mp3 が 1、0001.mp3 が 2
    await addFiles(contentId, ['0002.mp3', '0003.mp3', '0001.mp3']);
    const article = await makeArticle(
      '[一](ta:audio/1) [二](ta:audio/2) [三](ta:audio/3) [外](ta:audio/4)'
    );

    expect(await rewrite()).toBe(true);

    expect(await bodyOf(article.id)).toBe(
      '[一](ta:file/2) [二](ta:file/0) [三](ta:file/1) [外](ta:audio/4)'
    );
  });

  it.each(['video', 'other'] as const)('%s も ta:file/<fileIndex> に書き換わる', async (kind) => {
    await makeSet({ kind, fileCount: 2 });
    await addFiles(contentId, ['0001.mp4', '0002.bin']);
    const article = await makeArticle(`[二](ta:${kind}/2)`);

    expect(await rewrite()).toBe(true);

    expect(await bodyOf(article.id)).toBe('[二](ta:file/1)');
  });

  it('作品ファイルに保存名が見つからなければ書き換えない', async () => {
    await makeSet({ kind: 'audio', fileCount: 2 });
    await addFiles(contentId, ['0001.mp3', null]);
    const article = await makeArticle('[一](ta:audio/1) [二](ta:audio/2)');

    expect(await rewrite()).toBe(true);

    expect(await bodyOf(article.id)).toBe('[一](ta:file/0) [二](ta:audio/2)');
  });

  describe('取り込み先が同じ家族の別の作品', () => {
    const child = () =>
      db.content.create({
        data: { title: '差分', contentTypeId: 'manga', parentContentId: contentId }
      });

    it('差分に入った images は ta:content/<id>/page/n', async () => {
      const variant = await child();
      await makeSet({ importedContentId: variant.id });
      const article = await makeArticle('![](ta:images/2) ![](ta:images/3)');

      expect(await rewrite()).toBe(true);

      expect(await bodyOf(article.id)).toBe(
        `![](ta:content/${variant.id}/page/2) ![](ta:images/3)`
      );
    });

    it('差分に入った audio は ta:content/<id>/file/<i>', async () => {
      const variant = await child();
      await makeSet({ kind: 'audio', fileCount: 2, importedContentId: variant.id });
      await addFiles(variant.id, ['0002.mp3', '0001.mp3']);
      const article = await makeArticle('[一](ta:audio/1)');

      expect(await rewrite()).toBe(true);

      expect(await bodyOf(article.id)).toBe(`[一](ta:content/${variant.id}/file/1)`);
    });

    it('本体 images と差分 audio が混在しても、それぞれ自分の取り込み先を指す', async () => {
      const variant = await child();
      await makeSet();
      await makeSet({ kind: 'audio', fileCount: 1, importedContentId: variant.id });
      await addFiles(variant.id, ['0001.wav']);
      const article = await makeArticle('![](ta:images/1) [音](ta:audio/1)');

      expect(await rewrite()).toBe(true);

      expect(await bodyOf(article.id)).toBe(`![](ta:page/1) [音](ta:content/${variant.id}/file/0)`);
    });

    it('記事は家族の本体を指す。本体の images と兄弟の作品ファイルを同じ家族として指せる', async () => {
      await child();
      const sibling = await db.content.create({
        data: { title: '兄弟', contentTypeId: 'manga', parentContentId: contentId }
      });
      await makeSet({ importedContentId: contentId });
      await makeSet({ kind: 'other', fileCount: 1, importedContentId: sibling.id });
      await addFiles(sibling.id, ['0001.zip']);
      const article = await makeArticle('![](ta:images/1) [](ta:other/1)');

      expect(await rewrite()).toBe(true);

      expect(await bodyOf(article.id)).toBe(`![](ta:page/1) [](ta:content/${sibling.id}/file/0)`);
    });

    it('家族の外の作品に入った束は書き換えない', async () => {
      await makeSet({ importedContentId: otherContentId });
      await makeSet({ kind: 'audio', fileCount: 1, importedContentId: otherContentId });
      await addFiles(otherContentId, ['0001.mp3']);
      const article = await makeArticle('![](ta:images/1) [](ta:audio/1)');

      expect(await rewrite()).toBe(false);
      expect(await bodyOf(article.id)).toBe('![](ta:images/1) [](ta:audio/1)');
    });

    it('ゴミ箱の差分は家族として数えない', async () => {
      const variant = await child();
      await db.content.update({ where: { id: variant.id }, data: { deletedAt: new Date() } });
      await makeSet({ importedContentId: variant.id });
      const article = await makeArticle('![](ta:images/1)');

      expect(await rewrite()).toBe(false);
      expect(await bodyOf(article.id)).toBe('![](ta:images/1)');
    });
  });

  it('コードの中の参照はそのまま', async () => {
    await makeSet({ kind: 'audio', fileCount: 1 });
    await addFiles(contentId, ['0001.mp3']);
    const article = await makeArticle('`ta:audio/1`\n\n```\n[](ta:audio/1)\n```\n\n[](ta:audio/1)');

    expect(await rewrite()).toBe(true);

    expect(await bodyOf(article.id)).toBe(
      '`ta:audio/1`\n\n```\n[](ta:audio/1)\n```\n\n[](ta:file/0)'
    );
  });
});
