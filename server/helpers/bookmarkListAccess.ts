import type { PrismaClient } from './prismaClient';
import { HttpError } from './HttpError';
import { maturityWhere, type AccessScope } from './contentScope';

/**
 * ブックマークリスト（BookmarkList）の認可。
 *
 * 認可判定をここに集約し、ルート側に生の where を撒かない（playlistAccess.ts と同型）。
 *
 * - 閲覧: 自分のもの or isShared なもの（admin でも他人の非共有は読めない）
 * - 編集 / 削除: **所有者のみ**。admin も他人のリストは書けないので、isAdmin 引数を
 *   意図的に取らない（引数があると呼び出し側で渡してしまい、なし崩しに admin が通るため）
 *
 * 他人の非共有リストは存在自体を伏せるため、無い場合と権限が無い場合を区別せず 404 にする。
 * 共有リストは存在が公開されているので、書き込みは 403（playlistAccess.ts と同じ）。
 */

/** 一覧・メタ更新で使う select。項目本体は含めず件数だけ _count で足りる */
export const BOOKMARK_LIST_SELECT = {
  id: true,
  userId: true,
  name: true,
  icon: true,
  isShared: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
  user: { select: { username: true } },
  _count: { select: { items: true } }
} as const;

/**
 * 他人の共有リストを読むときの select。件数は閲覧者が見られる作品の項目だけ数える
 * （詳細で hidden として落とす項目と同じ条件。件数から年齢制限の作品の数が漏れない）。
 * 削除済みでも制限に掛からなければ数える（詳細では「削除済み」の行として残るため）。
 */
export function sharedBookmarkListSelect(scope: AccessScope) {
  const clause = maturityWhere(scope);
  if (!clause) return BOOKMARK_LIST_SELECT;
  return {
    ...BOOKMARK_LIST_SELECT,
    _count: { select: { items: { where: { bookmark: { content: clause } } } } }
  } as const;
}

export interface BookmarkListRow {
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

/** パスパラメータの正の整数 id を取り出す。配列（`?id=a&id=b` 由来）・非正整数は 400 */
export function parseBookmarkListIdParam(raw: unknown): number {
  if (typeof raw !== 'string' || raw === '') throw new HttpError(400, 'id が不正です');
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'id が不正です');
  return id;
}

/** 「読める」リストの条件。自分のもの or 共有されているもの（書き込みの条件には影響しない） */
function readableWhere(userId: string) {
  return { OR: [{ userId }, { isShared: true }] };
}

/** 閲覧できるリストを返す。無ければ 404 */
export async function requireReadableBookmarkList(
  db: PrismaClient,
  id: number,
  userId: string
): Promise<BookmarkListRow> {
  const list = await db.bookmarkList.findFirst({
    where: { id, ...readableWhere(userId) },
    select: BOOKMARK_LIST_SELECT
  });
  if (!list) throw new HttpError(404, 'ブックマークリストが見つかりません');
  return list;
}

/**
 * 編集・削除できるリストを返す。**所有者のみ**（admin も通さない）。
 * 他人の共有リストは 403、他人の非共有・存在しない id は 404（存在を伏せる）。
 */
export async function requireWritableBookmarkList(
  db: PrismaClient,
  id: number,
  userId: string
): Promise<BookmarkListRow> {
  const list = await db.bookmarkList.findUnique({ where: { id }, select: BOOKMARK_LIST_SELECT });
  if (!list) throw new HttpError(404, 'ブックマークリストが見つかりません');
  if (list.userId === userId) return list;
  if (list.isShared) throw new HttpError(403, 'このブックマークリストを編集する権限がありません');
  throw new HttpError(404, 'ブックマークリストが見つかりません');
}
