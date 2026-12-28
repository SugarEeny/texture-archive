import { z } from 'zod';
import { HttpError } from '../helpers/HttpError';
import { parseDashboardBody } from '../helpers/dashboard/body';
import type { DashboardBody, DashboardFitMode } from '../helpers/dashboard/schema';
import type { DashboardRow, DashboardRowWithBody } from '../helpers/dashboardAccess';

/**
 * ダッシュボード API の DTO 変換と入力検証。
 * ルート本体（dashboards.ts）が行数の目安（250行）に収まるよう切り出している。
 *
 * 一覧（Summary）と詳細（Detail）を分けるのは、一覧が「自分の全件 + 他人の公開全件」を返すため。
 * body（グループ / ウィジェットの木）まで載せると、開いてもいない盤の中身まで毎回転送することになる。
 */

/**
 * 作成者名（ownerName）を1クエリで揃えるための relation 指定。
 * 実体は認可ヘルパの `DASHBOARD_SELECT` に組み込んであり（認可経路と一覧経路で同じ形を使うため）、
 * 参照しやすいようにここから再 export する。
 */
export { LIST_INCLUDE } from '../helpers/dashboardAccess';

export interface DashboardSummaryDto {
  id: string;
  name: string;
  icon: string;
  isPublic: boolean;
  sortOrder: number;
  cols: number;
  fitMode: DashboardFitMode;
  rowHeight: number;
  rows: number;
  allowOverlap: boolean;
  /** 閲覧者が所有者か。false なら編集 UI を出さない */
  isOwner: boolean;
  /** 他人の公開ダッシュボードを識別するための作成者名 */
  ownerName: string;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardDetailDto extends DashboardSummaryDto {
  body: DashboardBody;
}

/** DB 側は String 列なので、未知値は既定へ倒す（icon と同方針） */
function toFitMode(raw: string): DashboardFitMode {
  return raw === 'fit' ? 'fit' : 'scroll';
}

export function toSummaryDto(row: DashboardRow, viewerId: string): DashboardSummaryDto {
  return {
    id: row.id,
    name: row.name,
    icon: row.icon,
    isPublic: row.isPublic,
    sortOrder: row.sortOrder,
    cols: row.cols,
    fitMode: toFitMode(row.fitMode),
    rowHeight: row.rowHeight,
    rows: row.rows,
    allowOverlap: row.allowOverlap,
    isOwner: row.userId === viewerId,
    ownerName: row.user.username,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

export function toDetailDto(row: DashboardRowWithBody, viewerId: string): DashboardDetailDto {
  return {
    ...toSummaryDto(row, viewerId),
    // 壊れた body は空のキャンバスへ倒す（body.ts のコメント参照）。1件の破損で API を 500 にしない
    body: parseDashboardBody(row.body, row.id)
  };
}

/**
 * 入力を検証して返す。issues をそのまま返すのは他ルート（settings/views 等）と同じ形。
 * 未知キーは各スキーマの `.strict()` が弾く。
 */
export function parseDashboardInput<T>(schema: z.ZodType<T>, raw: unknown, message: string): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, message, { issues: parsed.error.issues });
  return parsed.data;
}
