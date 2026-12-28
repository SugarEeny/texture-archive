import type { PrismaClient } from '../prismaClient';
import { resolvePlatformType } from '../contentMapper/shared';
import { buildMergeDiff, type MergeCandidate, type MergeDiffField } from './mergePlan';

/**
 * 「片方を完全に削除して 1 件にまとめる」下見。数えるだけで何も変えない。
 */

export interface MergePreview {
  ok: boolean;
  message?: string;
  diff: MergeDiffField[];
  /** 消える側から残す側へ移る（または消える）件数 */
  counts: {
    tags: number;
    creators: number;
    bookmarks: number;
    progress: number;
    priceRecords: number;
    listItems: number;
    articles: number;
    relations: number;
    viewSessions: number;
    /** 指す先のページが無くなるので必ず消える */
    annotations: number;
    files: number;
  };
}

const EMPTY_COUNTS: MergePreview['counts'] = {
  tags: 0,
  creators: 0,
  bookmarks: 0,
  progress: 0,
  priceRecords: 0,
  listItems: 0,
  articles: 0,
  relations: 0,
  viewSessions: 0,
  annotations: 0,
  files: 0
};

export async function loadMergeCandidate(
  db: PrismaClient,
  id: number
): Promise<MergeCandidate | null> {
  const row = await db.content.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      score: true,
      label: true,
      externalId: true,
      url: true,
      // 全体 omit の列だが select で明示すれば読める。差分と採用の書き込みに要る
      description: true,
      releaseDate: true,
      releasedAt: true,
      volNumber: true,
      seriesId: true,
      maturityRatingId: true,
      // releaseDate の呼び名（releaseDateLabelOf）を残す側の種別で決めるための存在チェックだけ。
      // 既存の resolvePlatformType（contentMapper/shared）を再利用する
      contentPurchase: { select: { contentId: true } },
      contentSubscription: { select: { contentId: true } },
      contentSocialMedia: { select: { contentId: true } },
      contentTagAssignments: { select: { tagId: true } },
      contentCreatorAssignments: { select: { creatorId: true, creatorTypeId: true } }
    }
  });
  if (row === null) return null;
  const {
    contentTagAssignments,
    contentCreatorAssignments,
    contentPurchase,
    contentSubscription,
    contentSocialMedia,
    ...rest
  } = row;
  return {
    ...rest,
    platformType: resolvePlatformType({ contentPurchase, contentSubscription, contentSocialMedia }),
    tagIds: contentTagAssignments.map((t) => t.tagId),
    creatorKeys: contentCreatorAssignments.map((c) => `${c.creatorId}:${c.creatorTypeId}`)
  };
}

/**
 * 統合で残す側へ移る記事の数: 消える側の子の記事 + 消える側の本体が記事で .md を持つなら 1
 * （後者は残す側の子として作り直される。mergeArticles.ts）
 */
async function countArticlesToCarry(db: PrismaClient, dropId: number): Promise<number> {
  const [children, ownBody] = await Promise.all([
    db.content.count({ where: { parentContentId: dropId, contentTypeId: 'article' } }),
    db.content.count({
      where: {
        id: dropId,
        parentContentId: null,
        contentTypeId: 'article',
        contentFiles: { some: { fileName: { endsWith: '.md' } } }
      }
    })
  ]);
  return children + ownBody;
}

export async function previewMerge(
  db: PrismaClient,
  input: { keepId: number; dropId: number }
): Promise<MergePreview> {
  const { keepId, dropId } = input;
  if (keepId === dropId) {
    return { ok: false, message: '同じ作品どうしは指定できません', diff: [], counts: EMPTY_COUNTS };
  }
  const [keep, drop] = await Promise.all([
    loadMergeCandidate(db, keepId),
    loadMergeCandidate(db, dropId)
  ]);
  if (keep === null || drop === null) {
    return { ok: false, message: '作品が見つかりません', diff: [], counts: EMPTY_COUNTS };
  }

  // 実体を貸している作品を消すと借り手が中身を失う。先に整理してもらう
  const borrowers = await db.content.count({ where: { fileSourceContentId: dropId } });
  if (borrowers > 0) {
    return {
      ok: false,
      message: '他の作品がこの作品のファイル実体を参照しています',
      diff: buildMergeDiff(keep, drop),
      counts: EMPTY_COUNTS
    };
  }

  const [
    bookmarks,
    progress,
    priceRecords,
    listItems,
    articles,
    relations,
    viewSessions,
    annotations,
    files
  ] = await Promise.all([
    db.contentBookmark.count({ where: { contentId: dropId } }),
    db.contentProgress.count({ where: { contentId: dropId } }),
    db.priceRecord.count({ where: { contentId: dropId } }),
    db.contentListItem.count({ where: { contentId: dropId } }),
    countArticlesToCarry(db, dropId),
    db.contentRelation.count({
      where: { OR: [{ contentId: dropId }, { partnerContentId: dropId }] }
    }),
    db.viewSession.count({ where: { OR: [{ contentId: dropId }, { rootContentId: dropId }] } }),
    db.contentAnnotation.count({ where: { contentId: dropId } }),
    db.contentFile.count({ where: { contentId: dropId } })
  ]);

  return {
    ok: true,
    diff: buildMergeDiff(keep, drop),
    counts: {
      tags: drop.tagIds.length,
      creators: drop.creatorKeys.length,
      bookmarks,
      progress,
      priceRecords,
      listItems,
      articles,
      relations,
      viewSessions,
      annotations,
      files
    }
  };
}
