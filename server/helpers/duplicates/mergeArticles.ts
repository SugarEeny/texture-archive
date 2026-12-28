import path from 'node:path';
import { Prisma } from '../prismaClient';
import type { PrismaClient } from '../prismaClient';
import { invalidateContentRating } from '../../middleware/accessScope';
import { toAbsoluteContentPath } from '../storage';
import { logger } from '../logger';
import { findArticleFile } from '../contentArticle/articleFile';
import { articleFormatOf } from '../contentArticle/articleFormat';
import { readArticleBodyFile } from '../contentArticle/articleBodyFile';
import { createChildArticle } from '../contentArticle/articleVariantService';

/**
 * 重複統合での記事（Content + .md）の扱い。
 *
 * 記事は子の Content なので、消える側を削除すると Cascade で本文ごと消える。
 * 消える側の子の記事は残す側の本体へ付け替え、消える側の本体が記事なら残す側の子として作り直す。
 * 本文中の `ta:content/<消える側の id>/…` は書き換えない: 未解決の注記になるだけで、別の画像は指さない。
 */

type Tx = Prisma.TransactionClient;

/** 消える側の本体が記事のとき、トランザクションの前に読んでおく本文とメタ */
export interface DroppedArticle {
  body: string;
  label: string | null;
  url: string | null;
  releaseDate: Date | null;
  releasedAt: Date | null;
  collectedId: number | null;
}

export async function readDroppedMainArticle(
  db: PrismaClient,
  dataDir: string,
  dropId: number
): Promise<DroppedArticle | null> {
  const row = await db.content.findUnique({
    where: { id: dropId },
    select: {
      parentContentId: true,
      contentTypeId: true,
      path: true,
      label: true,
      url: true,
      releaseDate: true,
      releasedAt: true,
      articleCollectedId: true,
      contentFiles: { select: { fileIndex: true, fileName: true } }
    }
  });
  if (!row || row.parentContentId !== null || row.contentTypeId !== 'article' || !row.path) {
    return null;
  }
  const file = findArticleFile(row.contentFiles);
  if (!file?.fileName || articleFormatOf(file.fileName) !== 'md') return null;
  const body = await readArticleBodyFile(
    path.join(toAbsoluteContentPath(dataDir, row.path), file.fileName)
  );
  if (body === null) return null;
  return {
    body,
    label: row.label,
    url: row.url,
    releaseDate: row.releaseDate,
    releasedAt: row.releasedAt,
    collectedId: row.articleCollectedId
  };
}

/** 残す側の本体（残す側が子ならその親） */
export async function resolveKeepMainId(db: PrismaClient, keepId: number): Promise<number> {
  const keep = await db.content.findUnique({
    where: { id: keepId },
    select: { parentContentId: true }
  });
  return keep?.parentContentId ?? keepId;
}

/** 消える側の子の記事を残す側の本体へ付け替える（削除より前・トランザクションの中）。移した id を返す */
export async function moveChildArticles(
  tx: Tx,
  dropId: number,
  keepMainId: number
): Promise<number[]> {
  const where = { parentContentId: dropId, contentTypeId: 'article' };
  const moved = await tx.content.findMany({ where, select: { id: true } });
  if (moved.length === 0) return [];
  // path は保存済みの値なのでファイルは動かさない
  await tx.content.updateMany({ where, data: { parentContentId: keepMainId } });
  return moved.map((c) => c.id);
}

/** 移した記事の視聴制限を、統合後の残す側の本体にそろえる（scalars の書き込みの後で呼ぶ） */
export async function alignMovedArticleRatings(
  tx: Tx,
  keepMainId: number,
  movedIds: readonly number[]
): Promise<void> {
  if (movedIds.length === 0) return;
  const main = await tx.content.findUnique({
    where: { id: keepMainId },
    select: { maturityRatingId: true }
  });
  await tx.content.updateMany({
    where: { id: { in: [...movedIds] } },
    data: { maturityRatingId: main?.maturityRatingId ?? null }
  });
  for (const id of movedIds) invalidateContentRating(id);
}

/**
 * 消える側の本体の記事を残す側の子として作る（コミット後・purge の前）。
 * 失敗したら警告して false を返す。呼び出し側は purge を飛ばして .md を残す。
 */
export async function recreateDroppedArticle(
  db: PrismaClient,
  dataDir: string,
  keepMainId: number,
  article: DroppedArticle
): Promise<boolean> {
  try {
    await createChildArticle(db, dataDir, keepMainId, {
      body: article.body,
      label: article.label,
      url: article.url,
      releaseDate: article.releaseDate,
      releasedAt: article.releasedAt,
      collectedId: article.collectedId
    });
    return true;
  } catch (err) {
    logger.warn('duplicates', 'Failed to recreate dropped article; keeping its .md', {
      keepMainId,
      err
    });
    return false;
  }
}
