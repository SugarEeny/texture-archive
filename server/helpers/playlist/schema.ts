import { z } from 'zod';

/**
 * プレイリスト API の**境界を跨ぐ型**（zod スキーマと DTO）。
 *
 * このファイルは `zod` しか import しない。フロントは src/types/playlist.ts から
 * type-only で再 export して使うため、Express や Prisma を引き込むと
 * フロントの tsc が server の型拡張（req.user 等）まで解決しようとして落ちる
 * （server/helpers/dashboard/schema.ts と同じ取り決め）。
 *
 * 手で写さないのは、片方だけフィールドを増やしても typecheck が通り、
 * 実機で undefined 参照になるため。
 */

/** キュー／プレイリストのトラック数上限。**作品数ではない** */
export const MAX_QUEUE_TRACKS = 500;

export interface PlaylistDto {
  id: number;
  name: string;
  icon: string;
  isShared: boolean;
  sortOrder: number;
  /** 閲覧者が所有者か。false なら編集 UI を出さない（サーバも所有者以外の書き込みを弾く） */
  isOwner: boolean;
  /** 他人の共有プレイリストを識別するための作成者名 */
  ownerName: string;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
}

/** 詳細レスポンスの項目1件。作品情報は contents 側へ重複排除して載せる */
export interface PlaylistItemDto {
  id: number;
  contentId: number;
  fileIndex: number;
  fileName: string | null;
  position: number;
}

/** 展開1件ぶん。フロントの playQueueBuild がこれをキューアイテムへ変換する */
export interface PlayQueueTrackDto {
  contentId: number;
  fileIndex: number;
  fileName: string | null;
  kind: 'audio' | 'video';
  durationMs: number | null;
  contentTitle: string;
  thumbnailUrl: string | null;
  version: string;
  trackTitle: string | null;
  trackArtist: string | null;
  albumName: string | null;
  /** 取り込み元の元のファイル名。無ければ null（常に返す） */
  originalName: string | null;
}

// icon は contentListsDto / customViewSchema と同じく値域を狭めない。
// プリセットを1つ外したときに既存レコードが invalid にならないようにするためで、
// 未知キーはフロントの getViewIcon が既定へ倒す。
export const createPlaylistSchema = z
  .object({ name: z.string().min(1).max(50), icon: z.string().min(1).optional() })
  .strict();

export const patchPlaylistSchema = z
  .object({
    name: z.string().min(1).max(50).optional(),
    icon: z.string().min(1).optional(),
    isShared: z.boolean().optional()
  })
  .strict();

/** サイドバーの並べ替え。他人の id が混ざっても弾かず、自分の分だけ反映する（dashboards と同方針） */
export const reorderPlaylistsSchema = z
  .object({ ids: z.array(z.number().int().positive()).max(1000) })
  .strict();

/**
 * 項目1件の入力。
 *
 * **fileName は入口で NFC 正規化する**。macOS 由来のファイル名は NFD で届くことがあり、
 * 片側だけ正規化すると「引き直し鍵」がバイト比較で一致しなくなる。zod の transform に
 * 載せることで、ルート側が正規化を忘れても素通りしない形にしてある。
 */
export const playlistItemInputSchema = z
  .object({
    contentId: z.number().int().positive(),
    fileIndex: z.number().int().min(0),
    fileName: z
      .string()
      .min(1)
      .nullable()
      .optional()
      .transform((v) => (v == null ? null : v.normalize('NFC')))
  })
  .strict();

/**
 * 項目の一括投入（キューのスナップショット保存 = 全置換 / 末尾追加の両方で使う）。
 * 上限はキューと同じトラック数（作品数ではない）。
 */
export const playlistItemsSchema = z
  .object({ items: z.array(playlistItemInputSchema).max(MAX_QUEUE_TRACKS) })
  .strict();

/** 項目の並べ替え。ids は PlaylistItem.id（作品 id ではない） */
export const reorderPlaylistItemsSchema = z
  .object({ ids: z.array(z.number().int().positive()).max(MAX_QUEUE_TRACKS) })
  .strict();

export type PlaylistItemInput = z.infer<typeof playlistItemInputSchema>;

/**
 * 入力内の重複（同じ contentId + fileIndex）を**先頭優先**で畳む。
 *
 * @@unique([playlistId, contentId, fileIndex]) があるので、重複を含む配列をそのまま
 * createMany へ渡すと P2002 で 500 になる（SQLite の createMany に skipDuplicates は無い）。
 * 後勝ちにすると「並べ替えたつもりが後ろの位置に飛ぶ」ので先勝ちにする。
 */
export function dedupePlaylistItems(items: PlaylistItemInput[]): PlaylistItemInput[] {
  const seen = new Set<string>();
  const out: PlaylistItemInput[] = [];
  for (const item of items) {
    const key = `${item.contentId}:${item.fileIndex}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}
