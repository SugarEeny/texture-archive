import type { PrismaClient } from '../prismaClient';
import { withMaturity, type AccessScope } from '../contentScope';
import { canSeeAdultTags } from '../tagScope';
import { contentListInclude } from '../contentIncludes';
import { formatContentItem } from '../contentMapper';
import { PLAYABLE_QUEUE_TYPES } from '../playableContent';
import { fetchTrackFiles } from './trackFiles';
import { dropHiddenForViewer } from './visibility';
import type { BookmarkListItemDto, BookmarkListItemUnavailable } from './schema';

export const ITEM_ORDER = [{ position: 'asc' as const }, { bookmarkId: 'asc' as const }];

const BOOKMARK_SELECT = {
  id: true,
  contentId: true,
  fileIndex: true,
  positionStart: true,
  positionEnd: true,
  kind: true,
  comment: true,
  filePath: true,
  fileName: true,
  updatedAt: true
} as const;

const PLAYABLE_TYPES: readonly string[] = PLAYABLE_QUEUE_TYPES;

/**
 * 詳細の本体。**items（並び）・contents（作品）・files（曲）を分けて返す**。
 * 作品は contentId で重複排除して 1 回だけ載せ、閲覧者の権限で解決する（withMaturity）。
 * 見えない作品の項目も行は残し、unavailable で理由を返す。
 */
export async function loadBookmarkListDetail(
  db: PrismaClient,
  listId: number,
  userId: string,
  scope: AccessScope,
  isAdmin: boolean,
  isOwner: boolean
) {
  const rows = await db.bookmarkListItem.findMany({
    where: { listId },
    orderBy: ITEM_ORDER,
    select: {
      bookmarkId: true,
      position: true,
      excerpt: true,
      chapterTitle: true,
      createdAt: true,
      bookmark: { select: BOOKMARK_SELECT }
    }
  });

  const contentIds = [...new Set(rows.map((r) => r.bookmark.contentId))];
  const [visible, deleted] = contentIds.length
    ? await Promise.all([
        db.content.findMany({
          where: withMaturity({ id: { in: contentIds }, deletedAt: null }, scope),
          include: contentListInclude(userId, scope)
        }),
        db.content.findMany({
          // 持ち主以外には「削除済みかつ年齢制限に掛かる」作品も hidden にする（削除済みのまま残るとコメントが漏れる）
          where: isOwner
            ? { id: { in: contentIds }, deletedAt: { not: null } }
            : withMaturity({ id: { in: contentIds }, deletedAt: { not: null } }, scope),
          select: { id: true }
        })
      ])
    : [[], []];
  const visibleIds = new Set(visible.map((c) => c.id));
  const deletedIds = new Set(deleted.map((c) => c.id));

  const unavailableOf = (contentId: number): BookmarkListItemUnavailable =>
    deletedIds.has(contentId) ? 'deleted' : visibleIds.has(contentId) ? null : 'hidden';

  const allItems: BookmarkListItemDto[] = rows.map((r) => ({
    bookmarkId: r.bookmarkId,
    position: r.position,
    excerpt: r.excerpt,
    chapterTitle: r.chapterTitle,
    createdAt: r.createdAt.toISOString(),
    contentId: r.bookmark.contentId,
    fileIndex: r.bookmark.fileIndex,
    positionStart: r.bookmark.positionStart,
    positionEnd: r.bookmark.positionEnd,
    kind: r.bookmark.kind,
    comment: r.bookmark.comment,
    filePath: r.bookmark.filePath,
    fileName: r.bookmark.fileName,
    updatedAt: r.bookmark.updatedAt.toISOString(),
    unavailable: unavailableOf(r.bookmark.contentId)
  }));

  const { items, hiddenCount } = dropHiddenForViewer(allItems, isOwner);

  const playable = visible.filter((c) => PLAYABLE_TYPES.includes(c.contentTypeId));
  const files = await fetchTrackFiles(db, playable, items);

  return {
    items,
    contents: visible.map((row) => formatContentItem(row, isAdmin, canSeeAdultTags(scope))),
    files,
    hiddenCount
  };
}
