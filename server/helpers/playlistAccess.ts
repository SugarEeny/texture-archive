import type { PrismaClient } from './prismaClient';
import { HttpError } from './HttpError';

/**
 * プレイリスト（Playlist）の認可。
 *
 * 認可判定をここに集約し、ルート側に生の where を撒かない（dashboardAccess.ts / contentListAccess.ts
 * と同型）。共有プレイリストがあるため「閲覧できる」と「編集できる」が別条件になり、
 * ルートごとに書き分けると漏れる。
 *
 * - 閲覧: 自分のもの or isShared なもの
 * - 編集 / 削除: **所有者のみ**
 *
 * **admin を通さないのが ContentList との違い**。マイリストは共有ワークスペース的なので
 * 「作成者 or admin」だが、プレイリストは個人の選曲であり、admin が他人の選曲を並べ替える
 * 正当な理由がない（schema.prisma の Playlist のコメントと対）。
 * このため isAdmin 引数を**意図的に取らない** — 引数があると呼び出し側で
 * `isAdminRequest(req)` を渡してしまい、なし崩しに admin が通るようになるため
 * （dashboardAccess.ts と同じ理由・同じ形）。
 */

/** 作成者名（DTO の ownerName）と項目数を1クエリで揃えるための relation 指定 */
export const LIST_INCLUDE = {
  user: { select: { username: true } },
  _count: { select: { items: true } }
} as const;

/**
 * 一覧・メタ更新で使う select。**items 本体を含めない** —
 * 一覧は「自分の全件 + 他人の共有全件」を返すので、開いてもいない列の中身まで載せると
 * レスポンスが膨らむ（中身は GET /playlists/:id で1件ずつ取る）。件数だけ _count で足りる。
 */
export const PLAYLIST_SELECT = {
  id: true,
  userId: true,
  name: true,
  icon: true,
  isShared: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
  ...LIST_INCLUDE
} as const;

export interface PlaylistRow {
  id: number;
  userId: string;
  name: string;
  icon: string;
  isShared: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
  user: { username: string };
  _count: { items: number };
}

/**
 * パスパラメータのプレイリスト ID を取り出す。
 * Express の型が含む `string[]`（`?id=a&id=b` 由来）と非正整数を弾く
 * — contentListAccess.parseListIdParam と同型だが、パスパラメータは省略され得ないので
 * null を返さず必ず数値を返す（`as string` を撒かないための入口）。
 */
export function parsePlaylistIdParam(raw: unknown): number {
  if (typeof raw !== 'string' || raw === '') throw new HttpError(400, 'id が不正です');
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'id が不正です');
  return id;
}

/** 閲覧できるプレイリストを返す。自分のもの or 共有されているもの。無ければ 404 */
export async function requireReadablePlaylist(
  db: PrismaClient,
  id: number,
  userId: string
): Promise<PlaylistRow> {
  const playlist = await db.playlist.findFirst({
    where: { id, OR: [{ userId }, { isShared: true }] },
    select: PLAYLIST_SELECT
  });
  if (!playlist) throw new HttpError(404, 'プレイリストが見つかりません');
  return playlist;
}

/**
 * 編集・削除できるプレイリストを返す。**所有者のみ**（admin も通さない）。
 *
 * 存在しない場合と権限が無い場合を区別せず 404 にするのは、他ユーザーの非共有プレイリストの
 * 存在自体を伏せるため（dashboardAccess.requireWritableDashboard と同じ方針）。
 * 共有プレイリストは存在が公開されているので 403 で返す。
 */
export async function requireWritablePlaylist(
  db: PrismaClient,
  id: number,
  userId: string
): Promise<PlaylistRow> {
  const playlist = await db.playlist.findUnique({ where: { id }, select: PLAYLIST_SELECT });
  if (!playlist) throw new HttpError(404, 'プレイリストが見つかりません');
  if (playlist.userId === userId) return playlist;
  if (playlist.isShared) throw new HttpError(403, 'このプレイリストを編集する権限がありません');
  throw new HttpError(404, 'プレイリストが見つかりません');
}
