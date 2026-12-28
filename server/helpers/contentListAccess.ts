import type { PrismaClient } from './prismaClient';
import { HttpError } from './HttpError';

/**
 * マイリスト（ContentList）の認可とシステムリストの用意。
 *
 * 認可判定をここに集約し、ルート側に生の where を撒かない。共有リストがあるため
 * 「閲覧できる」と「編集できる」が別条件になり、ルートごとに書き分けると漏れる。
 *
 * - 閲覧: 自分のリスト or isShared なリスト
 * - 編集: 作成者 or admin（共有リストでも他ユーザーは追加・削除できない）
 * - メタ変更（リネーム / アイコン / 共有切替 / 削除）: 上記に加えてシステムリストは不可
 */

/** お気に入り（システムリスト）を識別する systemKey。1ユーザー1件を @@unique が保証する */
export const FAVORITES_SYSTEM_KEY = 'favorites';
export const FAVORITES_LIST_NAME = 'お気に入り';

export interface ContentListRow {
  id: number;
  userId: string;
  systemKey: string | null;
  name: string;
  icon: string;
  isShared: boolean;
  createdAt: Date;
}

const SELECT = {
  id: true,
  userId: true,
  systemKey: true,
  name: true,
  icon: true,
  isShared: true,
  createdAt: true
} as const;

/**
 * お気に入りリストを用意して返す。
 *
 * ユーザー作成時 seed ではなく GET 時 ensure にしているのは、既存ユーザー向けの
 * 移行スクリプトを不要にするため（このプロジェクトは `prisma migrate dev` を使わない）。
 * 並列 GET で @@unique([userId, systemKey]) が P2002 を返し得るので、
 * 衝突したら勝った側の行を読み直す。
 */
export async function ensureFavoritesList(
  db: PrismaClient,
  userId: string
): Promise<ContentListRow> {
  const existing = await db.contentList.findFirst({
    where: { userId, systemKey: FAVORITES_SYSTEM_KEY },
    select: SELECT
  });
  if (existing) return existing;

  try {
    return await db.contentList.create({
      data: {
        userId,
        systemKey: FAVORITES_SYSTEM_KEY,
        name: FAVORITES_LIST_NAME,
        icon: 'star'
      },
      select: SELECT
    });
  } catch {
    // 並列リクエストに先を越された。勝った側の行を返す
    const won = await db.contentList.findFirst({
      where: { userId, systemKey: FAVORITES_SYSTEM_KEY },
      select: SELECT
    });
    if (!won) throw new HttpError(500, 'お気に入りリストの作成に失敗しました');
    return won;
  }
}

/** 閲覧できるリストを返す。自分のもの or 共有されているもの。無ければ 404 */
export async function requireReadableList(
  db: PrismaClient,
  listId: number,
  userId: string
): Promise<ContentListRow> {
  const list = await db.contentList.findFirst({
    where: { id: listId, OR: [{ userId }, { isShared: true }] },
    select: SELECT
  });
  if (!list) throw new HttpError(404, 'リストが見つかりません');
  return list;
}

/**
 * 編集できるリストを返す。作成者か admin のみ。
 *
 * 存在しない場合と権限が無い場合を区別せず 404 にするのは、他ユーザーの非共有リストの
 * 存在自体を伏せるため（favorites 系ルートの IDOR 対策と同じ方針）。
 * 共有リストは存在が公開されているので 403 で返す。
 */
export async function requireWritableList(
  db: PrismaClient,
  listId: number,
  userId: string,
  isAdmin: boolean
): Promise<ContentListRow> {
  const list = await db.contentList.findUnique({ where: { id: listId }, select: SELECT });
  if (!list) throw new HttpError(404, 'リストが見つかりません');
  if (list.userId === userId || isAdmin) return list;
  if (list.isShared) throw new HttpError(403, 'このリストを編集する権限がありません');
  throw new HttpError(404, 'リストが見つかりません');
}

/**
 * リネーム・アイコン変更・共有切替・削除の可否。
 * システムリスト（お気に入り）は admin であっても変更できない。
 */
export function assertMutableMeta(list: ContentListRow): void {
  if (list.systemKey !== null) {
    throw new HttpError(403, 'お気に入りリストは変更できません');
  }
}

/**
 * クエリ / パスパラメータのリスト ID を数値化する。
 * 未指定は null（絞り込みなし）、不正値は 400。favorites.ts の parseTargetId と同型で、
 * Express の型が含む string[] も不正入力として弾く。
 */
export function parseListIdParam(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string') throw new HttpError(400, 'list が不正です');
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'list が不正です');
  return id;
}
