import type { z } from 'zod';
import { HttpError } from '../helpers/HttpError';
import type { BookmarkListDto } from '../helpers/bookmarkList/schema';
import type { BookmarkListRow } from '../helpers/bookmarkListAccess';

/**
 * ブックマークリスト API の DTO 変換と入力検証のうち、**server 側にしか要らないもの**。
 * 境界を跨ぐ型は helpers/bookmarkList/schema.ts にある。
 */

export * from '../helpers/bookmarkList/schema';

/** 入力を検証して返す。issues は errorHandler が extra としてクライアントへ流す */
export function parseBookmarkListInput<T>(schema: z.ZodType<T>, raw: unknown, message: string): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, message, { issues: parsed.error.issues });
  return parsed.data;
}

export function toBookmarkListDto(row: BookmarkListRow, viewerId: string): BookmarkListDto {
  return {
    id: row.id,
    name: row.name,
    icon: row.icon,
    isShared: row.isShared,
    isOwner: row.userId === viewerId,
    ownerName: row.user.username,
    sortOrder: row.sortOrder,
    itemCount: row._count.items,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}
