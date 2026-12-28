/**
 * 責務: ホーム設定（UserSetting の `home`）と手元のダッシュボード一覧から `/` の行き先を決める純粋関数
 * 利用元: HomeRedirect（`/` の index ルート）/ HomeTargetField（現在の選択表示）
 * 依存: なし（型のみ）
 * 注意: **存在チェックはサーバーではなくここで行う**。設定した盤は後から削除・非公開化され得るため、
 *       保存時に検証しても行き止まりは防げない。手元の一覧に無い（または他人の）ID は
 *       「自分の先頭 → それも無ければ空状態」の順に倒す。
 */
import type { HomeSetting } from '../types/homeSetting';
import type { DashboardSummary } from '../types/dashboard';

/** 自分のダッシュボードが1件も無いときの行き先。DashboardPage が空状態を出す */
const EMPTY_DASHBOARD_PATH = '/dashboard';

/** 自分の先頭ダッシュボードへのパス。無ければ空状態へ */
function firstOwnDashboardPath(dashboards: readonly DashboardSummary[]): string {
  const own = dashboards.find((d) => d.isOwner);
  return own ? `/dashboard/${own.id}` : EMPTY_DASHBOARD_PATH;
}

/** `/` を開いたときに飛ばす先のパスを決める */
export function resolveHomePath(
  setting: HomeSetting,
  dashboards: readonly DashboardSummary[]
): string {
  if (setting.kind === 'contents') return '/contents';
  if (setting.kind === 'dashboard') {
    // 他人の公開ダッシュボードは選択肢に出していないので、isOwner も条件に入れる
    // （非公開に戻された盤をホームにしたままだと毎回エラー画面になる）
    const found = dashboards.find((d) => d.id === setting.dashboardId && d.isOwner);
    return found ? `/dashboard/${found.id}` : firstOwnDashboardPath(dashboards);
  }
  return firstOwnDashboardPath(dashboards);
}
