import { purgeContentFiles } from '../contentPurge';
import { moveContentRelations } from '../contentRelations/moveContentRelations';
import { HttpError } from '../HttpError';
import type { PrismaClient } from '../prismaClient';
import { invalidateStatsCache } from '../stats/statsCache';
import { invalidateStorageUsageCache } from '../storage/usage/cache';
import { invalidateTitleIndexCache } from '../titleCarryover/titleIndexCache';
import { resolveMergeUpdate, type MergeAdoption } from './mergePlan';
import { loadMergeCandidate, previewMerge } from './previewMerge';
import {
  alignMovedArticleRatings,
  moveChildArticles,
  readDroppedMainArticle,
  recreateDroppedArticle,
  resolveKeepMainId
} from './mergeArticles';

/**
 * 2 作品を 1 件にまとめる。消える側は完全に削除する。
 *
 * **順序が本質**。Content への参照は onDelete: Cascade が多いので、消える側を
 * 削除する前に子を残す側へ移し終える必要がある。逆順にすると黙って道連れになる。
 * ViewSession.contentId は SetNull なので、これも削除前に付け替える。
 *
 * 逆に、残す側への**単値の書き込みだけは削除の後**でなければならない。externalId が
 * Content の @@unique([platformId, externalId]) に入っているため、消える側が生きて
 * いるうちにその値を残す側へ写すと自分自身と衝突する。
 */

export interface ApplyMergeInput {
  keepId: number;
  dropId: number;
  adopt: MergeAdoption;
}

export interface MergeResult {
  movedBookmarks: number;
  movedProgress: number;
  movedPriceRecords: number;
  movedViewSessions: number;
  removedAnnotations: number;
}

export async function applyMerge(
  db: PrismaClient,
  dataDir: string,
  input: ApplyMergeInput
): Promise<MergeResult> {
  const { keepId, dropId, adopt } = input;

  // 下見と同じ検証を通す。下見を経ずに直接叩かれても弾く
  const pre = await previewMerge(db, { keepId, dropId });
  if (!pre.ok) throw new HttpError(409, pre.message ?? '統合できません');

  const [keep, drop] = await Promise.all([
    loadMergeCandidate(db, keepId),
    loadMergeCandidate(db, dropId)
  ]);
  if (keep === null || drop === null) throw new HttpError(404, '作品が見つかりません');
  const update = resolveMergeUpdate(keep, drop, adopt);

  const dropContent = await db.content.findUnique({
    where: { id: dropId },
    select: { id: true, path: true, parentContentId: true }
  });

  // 消える側の本体が記事なら本文を先に読む（コミット後に残す側の子として作り直す）
  const droppedArticle = await readDroppedMainArticle(db, dataDir, dropId);
  const keepMainId = await resolveKeepMainId(db, keepId);
  let movedArticleIds: number[] = [];

  const result: MergeResult = {
    movedBookmarks: 0,
    movedProgress: 0,
    movedPriceRecords: 0,
    movedViewSessions: 0,
    removedAnnotations: pre.counts.annotations
  };

  await db.$transaction(async (tx) => {
    // --- 1. 採用した集合を残す側へ（単値は削除の後、下の 4 でやる） ---
    if (update.tagIds !== undefined) {
      await tx.contentTagAssignment.deleteMany({ where: { contentId: keepId } });
      await tx.contentTagAssignment.createMany({
        data: update.tagIds.map((tagId) => ({ contentId: keepId, tagId }))
      });
    }
    if (update.creatorKeys !== undefined) {
      await tx.contentCreatorAssignment.deleteMany({ where: { contentId: keepId } });
      await tx.contentCreatorAssignment.createMany({
        data: update.creatorKeys.map((key) => {
          const [creatorId, creatorTypeId] = key.split(':');
          return { contentId: keepId, creatorId: Number(creatorId), creatorTypeId };
        })
      });
    }

    // --- 2. 消える側の子を残す側へ移す（削除より前にやる） ---
    result.movedProgress = await mergeProgress(tx, dropId, keepId);

    const bm = await tx.contentBookmark.updateMany({
      where: { contentId: dropId },
      data: { contentId: keepId }
    });
    result.movedBookmarks = bm.count;

    // 支出統計はここにしか無いので必ず引き継ぐ
    const pr = await tx.priceRecord.updateMany({
      where: { contentId: dropId },
      data: { contentId: keepId }
    });
    result.movedPriceRecords = pr.count;

    // 記事は子の Content なので、削除の Cascade で消える前に残す側の本体へ付け替える
    movedArticleIds = await moveChildArticles(tx, dropId, keepMainId);

    // 作品の関連付けは残す側の本体へ。削除の Cascade で消える前に移す
    await moveContentRelations(tx, dropId, keepMainId);

    // マイリストは @@id([listId, contentId]) なので、両方に入っていると衝突する。
    // 残す側に既にある分は捨てる
    const keepLists = await tx.contentListItem.findMany({
      where: { contentId: keepId },
      select: { listId: true }
    });
    const already = new Set(keepLists.map((l) => l.listId));
    const dropLists = await tx.contentListItem.findMany({ where: { contentId: dropId } });
    for (const item of dropLists) {
      if (already.has(item.listId)) continue;
      await tx.contentListItem.update({
        where: { listId_contentId: { listId: item.listId, contentId: dropId } },
        data: { contentId: keepId }
      });
    }

    // 視聴履歴。contentId は SetNull FK なので削除前に付け替える必要があり、
    // rootContentId は FK が無いので手で付け替えないと残って統計の作品軸が割れる
    const vs = await tx.viewSession.updateMany({
      where: { contentId: dropId },
      data: { contentId: keepId }
    });
    await tx.viewSession.updateMany({
      where: { rootContentId: dropId },
      data: { rootContentId: keepId }
    });
    result.movedViewSessions = vs.count;

    // --- 3. 消える側を削除（残りは Cascade で消える） ---
    await tx.content.delete({ where: { id: dropId } });

    // --- 4. 採用した単値を残す側へ。消える側を消した後にやる ---
    // externalId は Content の @@unique([platformId, externalId]) の一部なので、
    // 消える側が生きているうちに「作品IDは消える側を採用」を書き込むと、
    // 消える側自身と衝突して P2002 でトランザクションごと失敗する。
    // 同一プラットフォームの重複を統合するときだけ起きる（＝この機能の主用途）。
    if (Object.keys(update.scalars).length > 0) {
      await tx.content.update({ where: { id: keepId }, data: update.scalars });
    }

    // --- 5. 移した記事の視聴制限を統合後の本体にそろえる（4 が変える分も含める） ---
    await alignMovedArticleRatings(tx, keepMainId, movedArticleIds);
  });

  // Phase 2: 低速 I/O とキャッシュ無効化はトランザクションの外
  // 本体の記事の作り直しに失敗したら purge を飛ばして .md を残す（統合自体は成功のまま）
  const articleSaved =
    droppedArticle === null ||
    (await recreateDroppedArticle(db, dataDir, keepMainId, droppedArticle));
  if (dropContent !== null && articleSaved) await purgeContentFiles(db, dataDir, dropContent);
  invalidateTitleIndexCache();
  invalidateStorageUsageCache();
  invalidateStatsCache('library');

  return result;
}

/** 読書位置を残す側へ寄せる。衝突は進んでいる位置と読了フラグの良い方を残す */
async function mergeProgress(
  tx: Parameters<Parameters<PrismaClient['$transaction']>[0]>[0],
  fromId: number,
  toId: number
): Promise<number> {
  const [from, to] = await Promise.all([
    tx.contentProgress.findMany({ where: { contentId: fromId } }),
    tx.contentProgress.findMany({ where: { contentId: toId } })
  ]);
  const toByKey = new Map(to.map((p) => [`${p.userId}:${p.fileIndex}`, p]));

  for (const fp of from) {
    const tp = toByKey.get(`${fp.userId}:${fp.fileIndex}`);
    if (tp === undefined) continue;
    await tx.contentProgress.update({
      where: { id: tp.id },
      data: {
        position: Math.max(tp.position, fp.position),
        isFinished: tp.isFinished || fp.isFinished
      }
    });
    await tx.contentProgress.delete({ where: { id: fp.id } });
  }

  const moved = await tx.contentProgress.updateMany({
    where: { contentId: fromId },
    data: { contentId: toId }
  });
  return moved.count;
}
