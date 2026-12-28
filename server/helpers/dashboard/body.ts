import { logger } from '../logger';
import { dashboardBodySchema, type DashboardBody } from './schema';

/**
 * Dashboard.body（JSON 文字列）の読み書き。
 *
 * 読み出しは userSettings/store.ts の parseOr と同じ方針で、壊れた行があっても例外にせず
 * 空のキャンバスへ倒す。1件の破損でダッシュボード一覧 API 全体が 500 になる方が実害が大きい。
 * ただしユーザーからは配置が消えたように見えるため、必ず warn を残して追跡できるようにする
 * （DB 側の文字列は壊れたまま残っているので、保存し直さない限り復旧の余地がある）。
 */

export const EMPTY_DASHBOARD_BODY: DashboardBody = { groups: [] };

export function parseDashboardBody(raw: string, dashboardId: string): DashboardBody {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    logger.warn('dashboard', 'Dashboard body is not valid JSON, falling back to an empty canvas', {
      dashboardId
    });
    return { groups: [] };
  }

  const parsed = dashboardBodySchema.safeParse(json);
  if (!parsed.success) {
    logger.warn(
      'dashboard',
      'Dashboard body does not match the schema, falling back to an empty canvas',
      {
        dashboardId,
        issues: parsed.error.issues.slice(0, 5)
      }
    );
    return { groups: [] };
  }
  return parsed.data;
}

export function serializeDashboardBody(body: DashboardBody): string {
  return JSON.stringify(body);
}
