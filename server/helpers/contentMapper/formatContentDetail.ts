import { computeProgressPercent, computeIsCompleted } from '../progressUtils';
import { computeTotalPages } from '../viewerPaging';
import {
  mapCreatorList,
  mapTags,
  mapFiles,
  resolvePlatformType,
  type CreatorAssignment,
  type TagAssignmentWithCategory,
  type ProgressEntry,
  type FileEntry,
  type BookmarkEntry,
  type PriceRecordEntry,
  type ChildVariantEntry
} from './shared';

export interface ContentDetailInput {
  id: number;
  title: string;
  score: number | null;
  volNumber: number | null;
  releaseDate: Date | null;
  releasedAt: Date | null;
  path: string | null;
  label: string | null;
  /** 紹介文。全体 omit の列なので詳細の取得側が omit を解除して渡す */
  description?: string | null;
  externalId: string | null;
  url: string | null;
  /** DB は String? なので語彙外の値も入りうる。出力時に 'rtl' | 'ltr' | null へ落とす */
  readingDirection: string | null;
  thumbnailPath: string | null;
  accessedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  contentTypeId: string | null;
  contentType: { name: string } | null;
  maturityRatingId: string | null;
  maturityRating: { name: string } | null;
  platform: { name: string } | null;
  series: { id: number; title: string } | null;
  contentPurchase: {
    publisherId?: number | null;
    publisher: { name: string } | null;
    authorId?: number | null;
    author?: { name: string } | null;
  } | null;
  contentSubscription: {
    authorId?: number | null;
    author: { name: string } | null;
    plan?: { name: string } | null;
  } | null;
  contentSocialMedia: {
    authorId?: number | null;
    author: { name: string } | null;
  } | null;
  contentCreatorAssignments: CreatorAssignment[];
  contentTagAssignments: TagAssignmentWithCategory[];
  contentFiles: FileEntry[];
  contentProgress: ProgressEntry[];
  contentBookmarks: BookmarkEntry[];
  priceRecords: PriceRecordEntry[];
  childVariants: ChildVariantEntry[];
  parentContent: {
    id: number;
    title: string;
    contentPurchase: unknown;
    contentSubscription: unknown;
    contentSocialMedia: unknown;
  } | null;
  /**
   * 実体の貸し元。null なら自分で実体を持つ。
   * include で必ず取るので実行時は常に存在するが、手書きのテスト用 mock を
   * 全部壊さないよう型は optional にしてある。
   */
  fileSource?: { id: number; title: string } | null;
}

function mapProgress(progress: ProgressEntry[] | undefined) {
  return (progress ?? []).map((pr) => ({
    fileIndex: pr.fileIndex,
    position: pr.position,
    isFinished: pr.isFinished
  }));
}

function mapBookmarks(bookmarks: BookmarkEntry[] | undefined) {
  return (bookmarks ?? []).map((b) => ({
    id: b.id,
    kind: b.kind,
    fileIndex: b.fileIndex,
    positionStart: b.positionStart,
    positionEnd: b.positionEnd,
    comment: b.comment,
    filePath: b.filePath,
    fileName: b.fileName,
    createdAt: b.createdAt.toISOString()
  }));
}

function mapPriceRecords(records: PriceRecordEntry[] | undefined) {
  return (records ?? []).map((r) => ({
    id: r.id,
    priceType: r.priceType,
    price: r.price,
    currency: r.currency,
    baseAmount: r.baseAmount,
    baseCurrency: r.baseCurrency,
    note: r.note,
    acquiredAt: r.acquiredAt.toISOString(),
    acquiredTimeKnown: r.acquiredTimeKnown,
    expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
    subscriptionPlanName: r.subscriptionPlan?.name ?? null,
    // title はサーバ側で必ず文字列にする（title ?? externalId）。採録の payload（巨大 JSON）を
    // 詳細 API の経路へ持ち込まないための近似で、正式な題名の再解決ではない
    collected: r.collectedMetadata
      ? {
          id: r.collectedMetadata.id,
          title: r.collectedMetadata.title ?? r.collectedMetadata.externalId
        }
      : null
  }));
}

function mapChildVariants(variants: ChildVariantEntry[] | undefined, canSeeAdult: boolean) {
  return (variants ?? []).map((v) => ({
    id: v.id,
    title: v.title,
    label: v.label || null,
    score: v.score ?? null,
    contentType: v.contentType?.name || '',
    contentTypeId: v.contentTypeId || '',
    maturityRatingId: v.maturityRatingId || '',
    thumbnailUrl: v.thumbnailPath ? `/api/media/${v.id}/thumbnail` : null,
    creators: v.contentCreatorAssignments.map((a) => ({
      id: a.creator.id,
      name: a.creator.name,
      roleId: a.creatorTypeId
    })),
    tags: mapTags(v.contentTagAssignments, false, canSeeAdult),
    files: mapFiles(v.contentFiles)
  }));
}

/** 語彙外の値（手で入った文字列など）はフロントの判別ユニオンを壊すので null に落とす */
function toReadingDirection(value: string | null): 'rtl' | 'ltr' | null {
  return value === 'rtl' || value === 'ltr' ? value : null;
}

/**
 * @param canSeePurchase 購入額を返してよいか（admin のみ true）。false なら
 *   priceRecords を空配列にする（キーは残す）
 */
export function formatContentDetail(
  p: ContentDetailInput,
  canSeePurchase = true,
  canSeeAdult = false
) {
  const subAuthorId = p.contentSubscription?.authorId ?? null;
  const smAuthorId = p.contentSocialMedia?.authorId ?? null;
  const purchaseAuthorId = p.contentPurchase?.authorId ?? null;
  return {
    id: p.id,
    title: p.title,
    score: p.score,
    volNumber: p.volNumber,
    releaseDate: p.releaseDate ? p.releaseDate.toISOString() : null,
    releasedAt: p.releasedAt ? p.releasedAt.toISOString() : null,
    path: p.path || null,
    label: p.label || null,
    description: p.description ?? null,
    externalId: p.externalId || null,
    url: p.url || null,
    readingDirection: toReadingDirection(p.readingDirection),
    thumbnailUrl: p.thumbnailPath ? `/api/media/${p.id}/thumbnail` : null,
    accessedAt: p.accessedAt ? p.accessedAt.toISOString() : null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),

    contentTypeId: p.contentTypeId || '',
    contentTypeName: p.contentType?.name || '',
    maturityRatingId: p.maturityRatingId || '',
    maturityRatingLabel: p.maturityRating?.name || '',
    platformName: p.platform?.name || '',
    platformType: resolvePlatformType(p),

    publisherName: p.contentPurchase?.publisher?.name || '',
    publisherId: p.contentPurchase?.publisherId ?? null,
    purchaseAuthorName: p.contentPurchase?.author?.name || '',
    purchaseAuthorId,
    seriesTitle: p.series?.title || '',
    seriesId: p.series?.id ?? null,

    authorName: p.contentSubscription?.author?.name || '',
    authorId: subAuthorId,
    subscriptionPlanName: p.contentSubscription?.plan?.name || '',

    socialMediaAuthorName: p.contentSocialMedia?.author?.name ?? null,
    socialMediaAuthorId: smAuthorId,

    creatorList: mapCreatorList(
      p.contentCreatorAssignments,
      subAuthorId,
      smAuthorId,
      purchaseAuthorId
    ),
    tags: mapTags(p.contentTagAssignments, true, canSeeAdult),
    files: mapFiles(p.contentFiles),
    progress: mapProgress(p.contentProgress),
    bookmarks: mapBookmarks(p.contentBookmarks),
    priceRecords: canSeePurchase ? mapPriceRecords(p.priceRecords) : [],
    childVariants: mapChildVariants(p.childVariants, canSeeAdult),
    parentContent: p.parentContent
      ? {
          id: p.parentContent.id,
          title: p.parentContent.title,
          platformType: resolvePlatformType(p.parentContent)
        }
      : null,
    fileSource: p.fileSource ? { id: p.fileSource.id, title: p.fileSource.title } : null,

    progressPercent: computeProgressPercent(
      p.contentFiles,
      p.contentProgress,
      p.contentTypeId ?? undefined
    ),
    isCompleted: computeIsCompleted(p.contentFiles.length, p.contentProgress),
    totalPages: computeTotalPages({
      contentTypeId: p.contentTypeId ?? '',
      path: p.path,
      contentFiles: p.contentFiles
    })
  };
}
