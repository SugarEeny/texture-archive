import type { PrismaClient } from '../server/helpers/prismaClient';
import {
  createChildArticle,
  saveArticleBody
} from '../server/helpers/contentArticle/articleVariantService';
import type { SeedFileSession } from './seedFiles/seedFileSession';
import { buildSeedFileSpec, buildVariantSpec } from './seedFiles/seedFileSpec';

/**
 * 開発用シードの記事。記事は `Content`（contentTypeId='article'）+ 実ファイル `article.md` なので、
 * 書き込みは本番と同じサービス（articleVariantService）を通す。
 * `dataDir` は開発サーバーと同じ（server/config）。書くのはサービスが作品ごとに決める場所
 * （`buildContentPath`）だけで、既存の `data/` の他の中身には触れない。
 */

/** 外部ホストの画像は描画されず alt に落ちる仕様なので、あえて混ぜて開発 DB でも確かめられるようにする */
const EXTERNAL_IMAGE = '![外部画像](https://example.com/never-loaded.png)';

/**
 * 作品の子の記事を 1 件作る。`article` は掲載記事、`post` は投稿文（どちらも子の記事になる）。
 * 公開日時と URL は呼び出し側の値を写し、題名は label へ入れる。
 * 記事内の画像は `ta:page/N`（1始まり）で本体の n ページ目を指す。
 */
export async function seedChildArticle(
  db: PrismaClient,
  dataDir: string,
  contentId: number,
  kind: 'article' | 'post',
  title: string,
  opts: { hasPages: boolean; publishedAt?: Date | null; url?: string | null }
): Promise<void> {
  const cover = opts.hasPages ? '\n\n![表紙](ta:page/1)\n' : '';
  const body =
    kind === 'article'
      ? `${title} の記事本文サンプルです。\n\n> 引用ブロックもそのまま出ます。\n${cover}\n外部ホストの画像は描画されず alt に落ちます: ${EXTERNAL_IMAGE}\n`
      : `${title} を公開しました！${cover}\n#サンプル #タグ\n`;
  await createChildArticle(db, dataDir, contentId, {
    body,
    label: title,
    url: opts.url ?? null,
    releaseDate: opts.publishedAt ?? null,
    releasedAt: opts.publishedAt ?? null
  });
}

/**
 * 記事のサンプルを 2 組足す。
 * 1. 記事だけの作品（本体が記事・ファイル無し）: `saveArticleBody` で .md を書く
 * 2. ページ付きの作品 + 差分（バリアント）+ 子の記事: 本文の `ta:page/1` は本体、
 *    `ta:content/<バリアント id>/page/1` はバリアントの 1 ページ目を指す
 */
export async function seedArticleSamples(
  db: PrismaClient,
  dataDir: string,
  platformId: number,
  publisherId: number,
  seedFiles: SeedFileSession
): Promise<void> {
  const standalone = await db.content.create({
    data: {
      title: '記事だけの作品（サンプル）',
      contentTypeId: 'article',
      platformId,
      maturityRatingId: 'all',
      releaseDate: new Date(Date.UTC(2025, 0, 10)),
      contentPurchase: { create: { publisherId } }
    }
  });
  await saveArticleBody(
    db,
    dataDir,
    standalone.id,
    `# 記事だけの作品\n\nファイルを持たず、本文（article.md）だけで成り立つ作品のサンプルです。\n\n- 箇条書き\n- 引用や画像も使えます\n\n> 引用ブロック\n\n${EXTERNAL_IMAGE}\n`
  );

  const main = await db.content.create({
    data: {
      title: '記事つきCG集（サンプル）',
      contentTypeId: 'cg',
      platformId,
      maturityRatingId: 'all',
      releaseDate: new Date(Date.UTC(2025, 1, 14)),
      contentPurchase: { create: { publisherId } }
    }
  });
  const variant = await db.content.create({
    data: {
      title: main.title,
      label: '差分',
      contentTypeId: 'cg',
      platformId,
      maturityRatingId: 'all',
      parentContentId: main.id,
      releaseDate: new Date(Date.UTC(2025, 1, 20))
    }
  });
  // ファイルは seed の最後の flush で置く。差分は本体のページに印を重ねた絵
  const mainSpec = buildSeedFileSpec({ title: main.title, contentTypeId: 'cg', fileCount: 3 });
  if (mainSpec) {
    seedFiles.add(main.id, mainSpec);
    seedFiles.add(variant.id, buildVariantSpec(mainSpec, { title: main.title, pages: 2 }));
  }
  await createChildArticle(db, dataDir, main.id, {
    label: '制作メモ',
    url: 'https://example.com/posts/sample',
    releaseDate: new Date(Date.UTC(2025, 1, 15)),
    releasedAt: new Date(Date.UTC(2025, 1, 15)),
    body: [
      '# 制作メモ',
      '',
      '本体の表紙:',
      '',
      '![本体の表紙](ta:page/1)',
      '',
      '差分の 1 ページ目:',
      '',
      `![差分の1枚目](ta:content/${variant.id}/page/1)`,
      '',
      `外部ホストの画像は描画されず alt に落ちます: ${EXTERNAL_IMAGE}`,
      ''
    ].join('\n')
  });
}
