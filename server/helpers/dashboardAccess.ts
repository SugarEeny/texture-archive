import type { PrismaClient } from './prismaClient';
import { HttpError } from './HttpError';

/**
 * ダッシュボード（Dashboard）の認可。
 *
 * 認可判定をここに集約し、ルート側に生の where を撒かない（contentListAccess.ts と同型）。
 * 公開ダッシュボードがあるため「閲覧できる」と「編集できる」が別条件になり、
 * ルートごとに書き分けると漏れる。
 *
 * - 閲覧: 自分のもの or isPublic なもの
 * - 編集 / 削除: **所有者のみ**
 *
 * **admin を通さないのが ContentList との違い**。マイリストは共有ワークスペース的なので
 * 「作成者 or admin」だが、ダッシュボードは個人の飾り棚であり、admin が他人の飾り付けを
 * 変える正当な理由がない（schema.prisma の Dashboard のコメントと対）。
 * このため isAdmin 引数を**意図的に取らない** — 引数があると呼び出し側で
 * `isAdminRequest(req)` を渡してしまい、なし崩しに admin が通るようになるため。
 */

/** 作成者名（DTO の ownerName）を1クエリで揃えるための relation 指定 */
export const LIST_INCLUDE = { user: { select: { username: true } } } as const;

/**
 * 一覧・メタ更新で使う select。**body を含めない** —
 * 一覧は最大で「自分の全件 + 他人の公開全件」を返すので、開いてもいない盤の中身まで載せると
 * レスポンスが膨らむ（中身は GET /dashboards/:id で1件ずつ取る）。
 */
export const DASHBOARD_SELECT = {
  id: true,
  userId: true,
  name: true,
  icon: true,
  isPublic: true,
  sortOrder: true,
  cols: true,
  fitMode: true,
  rowHeight: true,
  rows: true,
  allowOverlap: true,
  createdAt: true,
  updatedAt: true,
  ...LIST_INCLUDE
} as const;

/** 詳細取得・保存で使う select（DASHBOARD_SELECT + body） */
export const DASHBOARD_SELECT_WITH_BODY = { ...DASHBOARD_SELECT, body: true } as const;

export interface DashboardRow {
  id: string;
  userId: string;
  name: string;
  icon: string;
  isPublic: boolean;
  sortOrder: number;
  cols: number;
  fitMode: string;
  rowHeight: number;
  rows: number;
  allowOverlap: boolean;
  createdAt: Date;
  updatedAt: Date;
  user: { username: string };
}

export interface DashboardRowWithBody extends DashboardRow {
  /** JSON 文字列。読み出しは helpers/dashboard/body.ts の parseDashboardBody を通す */
  body: string;
}

/**
 * パスパラメータのダッシュボード ID（cuid）を取り出す。
 * Express の型が含む `string[]`（`?id=a&id=b` 由来）を不正入力として弾く
 * — contentListAccess.parseListIdParam と同型で、`as string` を撒かないための入口。
 */
export function parseDashboardIdParam(raw: unknown): string {
  if (typeof raw !== 'string' || raw === '') throw new HttpError(400, 'id が不正です');
  return raw;
}

/**
 * 閲覧できるダッシュボードを返す。自分のもの or 公開されているもの。無ければ 404。
 * 詳細取得をこの1クエリで済ませられるよう body ごと返す。
 */
export async function requireReadableDashboard(
  db: PrismaClient,
  id: string,
  userId: string
): Promise<DashboardRowWithBody> {
  const dashboard = await db.dashboard.findFirst({
    where: { id, OR: [{ userId }, { isPublic: true }] },
    select: DASHBOARD_SELECT_WITH_BODY
  });
  if (!dashboard) throw new HttpError(404, 'ダッシュボードが見つかりません');
  return dashboard;
}

/**
 * 編集・削除できるダッシュボードを返す。**所有者のみ**（admin も通さない）。
 *
 * 存在しない場合と権限が無い場合を区別せず 404 にするのは、他ユーザーの非公開ダッシュボードの
 * 存在自体を伏せるため（contentListAccess.requireWritableList と同じ方針）。
 * 公開ダッシュボードは存在が公開されているので 403 で返す。
 */
export async function requireWritableDashboard(
  db: PrismaClient,
  id: string,
  userId: string
): Promise<DashboardRow> {
  const dashboard = await db.dashboard.findUnique({ where: { id }, select: DASHBOARD_SELECT });
  if (!dashboard) throw new HttpError(404, 'ダッシュボードが見つかりません');
  if (dashboard.userId === userId) return dashboard;
  if (dashboard.isPublic) throw new HttpError(403, 'このダッシュボードを編集する権限がありません');
  throw new HttpError(404, 'ダッシュボードが見つかりません');
}
