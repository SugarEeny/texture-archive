import { invalidateContentRating } from '../../../middleware/accessScope';
import { moveContentRelations } from '../../contentRelations/moveContentRelations';
import { listRebuildCandidateSources } from '../../contentArticle/articleBodySources';
import { swapFamilyMainRefs } from '../../contentArticle/swapFamilyMainRefs';
import { reRootDiffGroups } from '../../diffGroups/reRootDiffGroups';
import type { PrismaClient } from '../../prismaClient';
import { logger } from '../../logger';
import { invalidateStatsCache } from '../../stats/statsCache';
import { invalidateStorageUsageCache } from '../../storage/usage/cache';
import { invalidateTitleIndexCache } from '../../titleCarryover/titleIndexCache';
import { alignMovedArticleRatings } from '../../duplicates/mergeArticles';
import { exchangeRelations } from './exchangeRelations';
import { buildPromotePlan } from './promotePlan';
import { validatePromote } from './validatePromote';

/**
 * 本体とバリアントを入れ替える（対象のバリアントが新しい本体になる）。
 *
 * 順序（前例 applyMerge）:
 *   tx の前: 検証 + 家族の .md の source を取る → 1 つの $transaction で DB を全部 →
 *   コミット後に .md を 1 件ずつ書き換え → キャッシュ無効化。
 * .md の書き換えは「2 回かけると元へ戻る」変換なので、失敗しても再試行しない（warn + failedArticleIds）。
 */
export interface PromoteResult {
  mainId: number;
  previousMainId: number;
  rewrittenArticles: number;
  failedArticleIds: number[];
}

export async function applyPromote(
  db: PrismaClient,
  dataDir: string,
  targetId: number
): Promise<PromoteResult> {
  const { oldMain, newMain, siblingIds, familyIds } = await validatePromote(db, dataDir, targetId);
  const ids = { oldMainId: oldMain.id, newMainId: newMain.id };
  const plan = buildPromotePlan(oldMain, newMain, siblingIds);
  const sources = await listRebuildCandidateSources(db, dataDir, targetId);

  await db.$transaction(async (tx) => {
    // externalId は (platformId, externalId) の @@unique に入る。交換の途中で互いに衝突するので、
    // どちらかが持っているときは先に両方外す（両方 null なら衝突しないので 1 段）
    if (plan.clearExternalIdFirst) {
      await tx.content.updateMany({
        where: { id: { in: [oldMain.id, newMain.id] } },
        data: { externalId: null }
      });
    }
    // 紹介文は本文の参照も張り替えて交換する（description は既定で omit されるので明示で読む）
    const descriptions = await tx.content.findMany({
      where: { id: { in: familyIds } },
      select: { id: true, description: true }
    });
    const descOf = (id: number): string | null =>
      descriptions.find((d) => d.id === id)?.description ?? null;
    const swapDesc = (text: string | null): string | null =>
      text === null ? null : swapFamilyMainRefs(text, ids);

    await tx.content.update({
      where: { id: oldMain.id },
      data: { ...plan.oldMainData, description: swapDesc(descOf(newMain.id)) }
    });
    await tx.content.update({
      where: { id: newMain.id },
      data: { ...plan.newMainData, description: swapDesc(descOf(oldMain.id)) }
    });
    // 兄弟の紹介文は交換せず、その行のまま張り替える（短い形は家族の本体を指すため）
    for (const sibId of plan.siblingIds) {
      const text = descOf(sibId);
      if (text === null) continue;
      const swapped = swapFamilyMainRefs(text, ids);
      if (swapped !== text) {
        await tx.content.update({ where: { id: sibId }, data: { description: swapped } });
      }
    }
    if (plan.siblingIds.length > 0) {
      await tx.content.updateMany({
        where: { id: { in: plan.siblingIds } },
        data: { parentContentId: plan.newParentId }
      });
    }

    await exchangeRelations(tx, oldMain.id, newMain.id);
    await reRootDiffGroups(tx, oldMain.id, newMain.id);
    // 作品の関連付けは本体に付くので、新しい本体へ移す
    await moveContentRelations(tx, oldMain.id, newMain.id);
    // 視聴履歴の作品軸（rootContentId は FK が無いので手で寄せる）
    await tx.viewSession.updateMany({
      where: { rootContentId: oldMain.id },
      data: { rootContentId: newMain.id }
    });

    // 家族の記事（子）の視聴制限は新しい本体の値にそろえる
    const articles = await tx.content.findMany({
      where: { id: { in: [oldMain.id, ...plan.siblingIds] }, contentTypeId: 'article' },
      select: { id: true }
    });
    await alignMovedArticleRatings(
      tx,
      newMain.id,
      articles.map((a) => a.id)
    );
  });

  // コミット後: .md の参照を張り替える。失敗は warn のみ（再試行すると元へ戻ってしまう）
  let rewrittenArticles = 0;
  const failedArticleIds: number[] = [];
  for (const source of sources) {
    try {
      if (await source.update((body) => swapFamilyMainRefs(body, ids))) rewrittenArticles++;
    } catch (err) {
      failedArticleIds.push(source.id);
      logger.warn('promote', 'Failed to rewrite article refs after promote', {
        articleId: source.id,
        err
      });
    }
  }

  for (const id of familyIds) invalidateContentRating(id);
  invalidateTitleIndexCache();
  invalidateStatsCache();
  invalidateStorageUsageCache();

  return {
    mainId: newMain.id,
    previousMainId: oldMain.id,
    rewrittenArticles,
    failedArticleIds
  };
}
