import { z } from 'zod';
import { HttpError } from '../helpers/HttpError';
import type { PlaylistDto, PlaylistItemDto } from '../helpers/playlist/schema';
import type { PlaylistRow } from '../helpers/playlistAccess';

/**
 * プレイリスト API の DTO 変換と入力検証のうち、**server 側にしか要らないもの**。
 * 境界を跨ぐ型（zod スキーマ / DTO インタフェース）は helpers/playlist/schema.ts にあり、
 * フロントはそちらを type-only で再 export する（Express / Prisma を引き込まないため）。
 */

export * from '../helpers/playlist/schema';

/**
 * 入力を検証して返す。issues をそのまま返すのは dashboardsDto.parseDashboardInput と同じ形で、
 * errorHandler が extra を spread してクライアントへ流す。
 */
export function parsePlaylistInput<T>(schema: z.ZodType<T>, raw: unknown, message: string): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, message, { issues: parsed.error.issues });
  return parsed.data;
}

export function toPlaylistDto(row: PlaylistRow, viewerId: string): PlaylistDto {
  return {
    id: row.id,
    name: row.name,
    icon: row.icon,
    isShared: row.isShared,
    sortOrder: row.sortOrder,
    isOwner: row.userId === viewerId,
    ownerName: row.user.username,
    itemCount: row._count.items,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

export function toPlaylistItemDto(row: PlaylistItemDto): PlaylistItemDto {
  return {
    id: row.id,
    contentId: row.contentId,
    fileIndex: row.fileIndex,
    fileName: row.fileName,
    position: row.position
  };
}
