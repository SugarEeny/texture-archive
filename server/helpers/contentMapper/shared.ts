import type { Prisma } from '../prismaClient';

// Minimal input interfaces — compatible with Prisma ContentListRow/ContentDetailRow
// but also with test fixtures that omit unreferenced fields.

export interface CreatorAssignment {
  creator: { id: number; name: string } | null;
  creatorType: { id: string; name: string } | null;
}

export interface TagAssignment {
  tag: {
    id: number;
    title: string;
    primaryParent?: { title: string; adult?: boolean } | null;
  } | null;
}

export interface TagAssignmentWithCategory {
  tag: {
    id: number;
    title: string;
    primaryParent?: { title: string; adult?: boolean } | null;
    iconPath?: string | null;
    category?: { name: string } | null;
  } | null;
}

export interface ProgressEntry {
  fileIndex: number;
  position: number;
  isFinished: boolean;
}

export interface FileEntry {
  fileIndex: number;
  fileName: string | null;
  length: number | null;
  fileSize?: bigint | number | null;
  // 音声（audio/voice）の埋め込みタグ。他の種別では null
  trackTitle?: string | null;
  trackArtist?: string | null;
  albumName?: string | null;
  trackNo?: number | null;
  /** 採録から取り込んだときの元のファイル名（表示とダウンロード名だけに使う。fileName は変えない） */
  originalName?: string | null;
}

export interface BookmarkEntry {
  id: number;
  /** 'position'（位置）| 'file'（曲単体） */
  kind: string;
  fileIndex: number;
  positionStart: number;
  positionEnd: number | null;
  comment: string | null;
  filePath: string | null;
  fileName: string | null;
  createdAt: Date;
}

export interface PriceRecordEntry {
  id: string;
  priceType: string;
  price: Prisma.Decimal | number | string | null;
  currency: string;
  baseAmount: Prisma.Decimal | number | null;
  baseCurrency: string | null;
  note: string | null;
  acquiredAt: Date;
  /** false なら acquiredAt は暦の日付（UTC 0 時）で、時刻不明 */
  acquiredTimeKnown: boolean;
  expiresAt: Date | null;
  subscriptionPlan: { name: string } | null;
  /**
   * この記録を採録から取り込んだなら、その採録（1対1）。手入力なら null。
   * include で必ず取るので実行時は常に存在するが、`fileSource` と同じ理由で
   * 手書きのテスト用 mock を壊さないよう optional にしてある。
   */
  collectedMetadata?: { id: number; title: string | null; externalId: string } | null;
}

export interface ChildVariantEntry {
  id: number;
  title: string;
  label: string | null;
  score: number | null;
  contentTypeId: string | null;
  contentType: { name: string } | null;
  maturityRatingId: string | null;
  thumbnailPath?: string | null;
  contentCreatorAssignments: Array<{
    creator: { id: number; name: string };
    creatorTypeId: string;
  }>;
  contentTagAssignments: TagAssignment[];
  contentFiles: FileEntry[];
}

// purchase（作者から買った作品）/ subscription / socialMedia の主著者は著者欄に別途表示されるため、
// author ロールの重複エントリを除外
export function mapCreatorList(
  assignments: CreatorAssignment[] | undefined,
  subAuthorId: number | null,
  smAuthorId: number | null,
  purchaseAuthorId: number | null = null
) {
  const mainAuthorId = subAuthorId ?? smAuthorId ?? purchaseAuthorId ?? null;
  return (assignments ?? [])
    .filter(
      (a) => !(mainAuthorId && a.creator?.id === mainAuthorId && a.creatorType?.id === 'author')
    )
    .map((a) => ({
      id: a.creator?.id,
      name: a.creator?.name,
      roleId: a.creatorType?.id || 'other',
      roleName: a.creatorType?.name || 'その他'
    }));
}

// TagAssignmentWithCategory は category? optional で list / detail 両対応
// category は includeCategory=true の場合のみセット(spread で optional になる)
/**
 * @param canSeeAdult 成人向けタグを見てよいか。**既定は見えない側（fail-closed）**。
 *   付与そのものは include の where で落とし済みなので、ここは主たる親の名前だけを伏せる
 *   （to-one の include は where で落とせない）。adult が無い（undefined）親は見える扱い
 */
export function mapTags(
  assignments: TagAssignmentWithCategory[] | undefined,
  includeCategory: boolean,
  canSeeAdult = false
) {
  return (assignments ?? []).map((a) => ({
    id: a.tag?.id,
    name: a.tag?.title,
    primaryParentTitle:
      a.tag?.primaryParent && (canSeeAdult || a.tag.primaryParent.adult !== true)
        ? a.tag.primaryParent.title
        : null,
    ...(includeCategory && {
      category: a.tag?.category?.name ?? null,
      // タグ画像は詳細だけ（一覧カードのタグ表示では使わない）
      iconPath: a.tag?.iconPath ?? null
    })
  }));
}

export function mapFiles(files: FileEntry[] | undefined) {
  return (files ?? []).map((f) => ({
    fileIndex: f.fileIndex,
    fileName: f.fileName,
    length: f.length,
    fileSize: f.fileSize != null ? Number(f.fileSize) : null,
    trackTitle: f.trackTitle ?? null,
    trackArtist: f.trackArtist ?? null,
    albumName: f.albumName ?? null,
    trackNo: f.trackNo ?? null,
    originalName: f.originalName ?? null
  }));
}

export function resolvePlatformType(p: {
  contentPurchase: unknown;
  contentSubscription: unknown;
  contentSocialMedia: unknown;
}): 'purchase' | 'subscription' | 'social_media' | 'other' {
  if (p.contentPurchase) return 'purchase';
  if (p.contentSubscription) return 'subscription';
  if (p.contentSocialMedia) return 'social_media';
  return 'other';
}
