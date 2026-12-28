import type { Prisma } from '../prismaClient';
import {
  mapCreatorList,
  mapTags,
  resolvePlatformType,
  type CreatorAssignment,
  type TagAssignment,
  type ProgressEntry,
  type FileEntry
} from './shared';
import {
  toMember,
  toCardVariantMember,
  type MemberRow,
  type CardVariantRow
} from '../variantGroup';
import { computeCardProgress } from './cardProgress';

export interface ContentItemInput {
  id: number;
  title: string;
  label?: string | null;
  releaseDate: Date | null;
  score: number | null;
  volNumber: number | null;
  contentTypeId: string | null;
  platformId: number | null;
  maturityRatingId: string | null;
  thumbnailPath: string | null;
  accessedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  /** ソフト削除日時。ゴミ箱一覧以外では常に null（buildDeletedFilter が除外するため） */
  deletedAt: Date | null;
  /** バリアント切替UI用。一覧では常に本体行なので childVariants から variantGroup を組む */
  childVariants?: CardVariantRow[];
  series: { id: number; title: string } | null;
  contentType: { name: string } | null;
  platform: { name: string } | null;
  maturityRating: { id: string; name: string } | null;
  contentPurchase: {
    publisherId: number | null;
    publisher: { name: string } | null;
    authorId?: number | null;
    author?: { name: string } | null;
  } | null;
  contentSubscription: {
    authorId?: number | null;
    author: { id?: number; name: string } | null;
    plan?: { name: string } | null;
  } | null;
  contentSocialMedia: {
    authorId?: number | null;
    author: { name: string } | null;
  } | null;
  contentCreatorAssignments: CreatorAssignment[];
  contentTagAssignments: TagAssignment[];
  priceRecords: Array<{
    priceType: string;
    price: Prisma.Decimal | number | string | null;
    currency: string;
    acquiredAt: Date;
  }> | null;
  contentFiles: FileEntry[];
  contentProgress: ProgressEntry[] | null;
}

/**
 * @param canSeePurchase 購入額を返してよいか（admin のみ true）。false の場合は
 *   **キーは残したまま値だけ落とす**。ContentBase.price は必須プロパティなので、
 *   キーごと消すと判別ユニオン3メンバー・mock ファクトリ・カード系テストへ波及する
 */
export function formatContentItem(p: ContentItemInput, canSeePurchase = true, canSeeAdult = false) {
  const subAuthorId = p.contentSubscription?.authorId ?? null;
  const smAuthorId = p.contentSocialMedia?.authorId ?? null;
  const purchaseAuthorId = p.contentPurchase?.authorId ?? null;
  const paidRecord = canSeePurchase
    ? ((p.priceRecords ?? []).find((r) => r.priceType === 'paid') ?? null)
    : null;
  const allProgress = (p.contentProgress ?? []) as Array<{
    fileIndex: number;
    position: number;
    isFinished: boolean;
  }>;
  const allFiles = (p.contentFiles ?? []) as Array<{
    fileIndex: number;
    fileName: string | null;
    length: number | null;
  }>;
  const cardProgress = computeCardProgress(allFiles, allProgress, p.contentTypeId);
  // バリアントが0件（本体のみ）なら空配列＝カード側の切替UI非表示
  const childVariants = p.childVariants ?? [];
  const selfMember: MemberRow = {
    id: p.id,
    title: p.title,
    label: p.label ?? null,
    contentTypeId: p.contentTypeId ?? '',
    thumbnailPath: p.thumbnailPath,
    maturityRatingId: p.maturityRatingId ?? null
  };
  // self は本体の cardProgress をそのまま流用（再計算しない）
  const hasOwnProgress =
    allProgress.length > 0 || childVariants.some((v) => v.contentProgress.length > 0);
  const variantGroup = childVariants.length
    ? [
        { ...toMember(selfMember, true), ...cardProgress },
        ...childVariants.map((v) => toCardVariantMember(v, false))
      ]
    : [];
  return {
    id: p.id,
    title: p.title,
    releaseDate: p.releaseDate ? p.releaseDate.toISOString() : null,
    score: p.score,
    contentType: p.contentType?.name || '',
    platformId: p.platformId || null,
    platformName: p.platform?.name || '',
    platformType: resolvePlatformType(p),
    progressPercent: cardProgress.progressPercent,
    isCompleted: cardProgress.isCompleted,
    maturityRating: p.maturityRating?.id || '',
    maturityRatingLabel: p.maturityRating?.name || '',
    publisherId: p.contentPurchase?.publisherId || null,
    publisherName: p.contentPurchase?.publisher?.name || '',
    purchaseAuthorName: p.contentPurchase?.author?.name || '',
    seriesName: p.series?.title || '',
    socialMediaAuthorName: p.contentSocialMedia?.author?.name || '',
    subscriptionAuthorName: p.contentSubscription?.author?.name || '',
    accessedAt: p.accessedAt ? p.accessedAt.toISOString() : null,
    thumbnailUrl: p.thumbnailPath ? `/api/media/${p.id}/thumbnail` : null,
    creatorList: mapCreatorList(
      p.contentCreatorAssignments,
      subAuthorId,
      smAuthorId,
      purchaseAuthorId
    ),
    tags: mapTags(p.contentTagAssignments, false, canSeeAdult),
    rating: p.score,
    type: p.contentTypeId || '',
    maturity: p.maturityRatingId || '',
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    deletedAt: p.deletedAt ? p.deletedAt.toISOString() : null,
    price: paidRecord ? Number(paidRecord.price) : null,
    currency: paidRecord?.currency,
    purchaseDate: paidRecord ? paidRecord.acquiredAt.toISOString() : null,
    subscriptionTier: p.contentSubscription?.plan?.name ?? null,
    lastReadPosition: cardProgress.lastReadPosition,
    lastReadFileIndex: cardProgress.lastReadFileIndex,
    currentFileLength: cardProgress.currentFileLength,
    fileCount: cardProgress.fileCount,
    positionPercent: cardProgress.positionPercent,
    files: cardProgress.files,
    variantGroup,
    /** リクエストしたユーザーが本体またはバリアントのどれかに進捗行を持つか（新着バッジの非表示判定用） */
    hasOwnProgress
  };
}
