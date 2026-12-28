// ダッシュボードの型は server 側の zod スキーマを唯一の正とし、type-only で再 export する
// （src/types/viewer.ts / contentsView.ts / customView.ts と同じ取り決め）。
// server/helpers/dashboard/schema.ts は `import { z } from 'zod'` しか持たないので境界を越えて安全。
export type {
  GridRect,
  BoxSurface,
  BoxBorder,
  BoxRadius,
  BoxOverflow,
  BoxStyle,
  ContentListWidget,
  ContentSingleWidget,
  TextWidget,
  LinkWidget,
  LinkWidgetItem,
  DashboardWidget,
  DashboardWidgetType,
  DashboardGroup,
  DashboardBody,
  DashboardFitMode,
  DashboardCols
} from '../../server/helpers/dashboard/schema';

import type {
  BoxStyle,
  DashboardBody,
  DashboardCols,
  DashboardFitMode
} from '../../server/helpers/dashboard/schema';

/**
 * 一覧用 DTO（server/routes/dashboardsDto.ts の DashboardSummaryDto と対応）。
 * body を含まないのは、サイドバーに全ユーザーの公開ダッシュボードを並べる際に
 * 中身まで運ぶと無駄が大きいため。中身は個別 GET で取る。
 */
export interface DashboardSummary {
  id: string;
  name: string;
  icon: string;
  isPublic: boolean;
  sortOrder: number;
  cols: DashboardCols;
  fitMode: DashboardFitMode;
  rowHeight: number;
  rows: number;
  /** 要素どうしの重なりを許すか */
  allowOverlap: boolean;
  /** 自分が所有しているか。false のものは閲覧専用（編集 UI を一切出さない） */
  isOwner: boolean;
  /** 所有者の表示名。他人の公開ダッシュボードにだけ意味がある */
  ownerName: string;
  createdAt: string;
  updatedAt: string;
}

/** 個別取得用 DTO（server/routes/dashboardsDto.ts の DashboardDetailDto と対応） */
export interface DashboardDetail extends DashboardSummary {
  body: DashboardBody;
}

/**
 * boxStyleSchema の既定値。フロントは zod を実行時に読み込まない（型のみ境界を越える）ので
 * 値はここに置く。src/types/dashboard.test.ts が zod 側の既定値との一致を機械強制する。
 *
 * 新規ウィジェットの既定スタイルとしてそのまま代入されるため **凍結してある**。
 * 現状の編集経路は必ず新しいオブジェクトを作るが、うっかり直接書き換えると
 * 「1つ直したら全部変わった」という形で表に出るので、書き込み側で即座に落とす。
 */
export const DEFAULT_BOX_STYLE: BoxStyle = Object.freeze({
  surface: 'none',
  bgOpacity: 1,
  border: 'none',
  borderSides: Object.freeze({ top: true, right: true, bottom: true, left: true }),
  radius: 'md',
  overflow: 'clip',
  rotate: 0
});

/** 新規ダッシュボードのキャンバス既定値（createDashboardSchema の既定値と一致させる） */
export const DEFAULT_CANVAS = {
  cols: 24 as DashboardCols,
  fitMode: 'scroll' as DashboardFitMode,
  rowHeight: 40,
  rows: 16,
  allowOverlap: false
};

export const EMPTY_DASHBOARD_BODY: DashboardBody = { groups: [] };

/** キャンバス設定 UI の選択肢 */
export const DASHBOARD_COLS_OPTIONS: readonly DashboardCols[] = [12, 24, 48];
export const GROUP_INNER_COLS_OPTIONS = [6, 12, 24] as const;
