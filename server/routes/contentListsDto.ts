import { z } from 'zod';
import { HttpError } from '../helpers/HttpError';

/**
 * マイリスト API の DTO 変換と入力スキーマ。
 * ルート本体（contentLists.ts）が行数の目安（250行）に収まるよう切り出している。
 */

export interface ContentListDto {
  id: number;
  name: string;
  icon: string;
  isShared: boolean;
  /** お気に入り（リネーム・削除・共有不可）か。クライアントへ systemKey 自体は露出しない */
  isSystem: boolean;
  isOwner: boolean;
  /** 他人の共有リストを識別するための作成者名 */
  ownerName: string;
  itemCount: number;
}

export interface ContentListItemDto {
  listId: number;
  contentId: number;
  addedAt: string;
}

/** findMany の include に渡す形。作成者名と項目数を1クエリで揃える */
export const LIST_INCLUDE = {
  user: { select: { username: true } },
  _count: { select: { items: true } }
} as const;

export interface ListRowWithMeta {
  id: number;
  userId: string;
  systemKey: string | null;
  name: string;
  icon: string;
  isShared: boolean;
  user: { username: string };
  _count: { items: number };
}

// icon は customViewSchema と同じく値域を狭めない（未知キーはフロントが既定へ倒す）
export const createListSchema = z
  .object({ name: z.string().min(1).max(50), icon: z.string().min(1).optional() })
  .strict();

export const patchListSchema = z
  .object({
    name: z.string().min(1).max(50).optional(),
    icon: z.string().min(1).optional(),
    isShared: z.boolean().optional()
  })
  .strict();

export const bulkItemsSchema = z
  .object({ contentIds: z.array(z.number().int().positive()).max(1000) })
  .strict();

export function parseListBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, 'リストの入力値が不正です');
  return parsed.data;
}

export function toContentListDto(row: ListRowWithMeta, userId: string): ContentListDto {
  return {
    id: row.id,
    name: row.name,
    icon: row.icon,
    isShared: row.isShared,
    isSystem: row.systemKey !== null,
    isOwner: row.userId === userId,
    ownerName: row.user.username,
    itemCount: row._count.items
  };
}
