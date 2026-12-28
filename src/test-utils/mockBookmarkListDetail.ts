import type {
  BookmarkListDetail,
  BookmarkListDto,
  BookmarkListFileDto,
  BookmarkListItemDto
} from '../types/bookmarkList';
import type { Content } from '../types/ui';
import { createMockPurchaseContent } from './mockContent';

/** ブックマークリストの項目 1 件（既定 = 作品 1 の画像 p.1）。 */
export function createMockBookmarkListItem(
  overrides: Partial<BookmarkListItemDto> = {}
): BookmarkListItemDto {
  return {
    bookmarkId: 1,
    position: 0,
    excerpt: null,
    chapterTitle: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    contentId: 1,
    fileIndex: 0,
    positionStart: 1,
    positionEnd: null,
    kind: 'position',
    comment: null,
    filePath: null,
    fileName: null,
    updatedAt: '2026-12-01T00:00:00.000Z',
    unavailable: null,
    ...overrides
  };
}

export function createMockBookmarkListFile(
  overrides: Partial<BookmarkListFileDto> = {}
): BookmarkListFileDto {
  return {
    contentId: 1,
    fileIndex: 0,
    fileName: null,
    durationMs: null,
    trackTitle: null,
    trackArtist: null,
    originalName: null,
    ...overrides
  };
}

/** ブックマークリスト一覧の 1 件（DTO にフィールドが増えたらここだけ直す）。 */
export function createMockBookmarkList(overrides: Partial<BookmarkListDto> = {}): BookmarkListDto {
  return {
    id: 1,
    name: 'リスト',
    icon: 'bookmark',
    isShared: false,
    isOwner: true,
    ownerName: 'admin',
    sortOrder: 0,
    itemCount: 0,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides
  };
}

/** ブックマークリストの詳細。contents は作品形式（type）つきの購入作品で渡す */
export function createMockBookmarkListDetail(
  overrides: Partial<BookmarkListDetail> = {}
): BookmarkListDetail {
  return {
    id: 1,
    name: 'リスト',
    icon: 'bookmark',
    isShared: false,
    isOwner: true,
    ownerName: 'admin',
    sortOrder: 0,
    itemCount: 0,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    items: [],
    files: [],
    hiddenCount: 0,
    contents: [],
    ...overrides
  };
}

export function createMockListContent(id: number, type: string, title = `作品${id}`): Content {
  return createMockPurchaseContent({ id, type, title, thumbnailUrl: `/thumb/${id}.jpg` });
}
