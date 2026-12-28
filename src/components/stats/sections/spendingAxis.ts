import { formatMonthAxis, formatMonthLabel, formatYearAxis, formatYearLabel } from './moneyFormat';
import type { StatsMonthlySpending, StatsYearlySpending } from '../../../services/api';

/**
 * 支出グラフの横軸の粒度。
 *
 * 年次は月次の畳み込みとして**同じレスポンスに同梱**されているので、切り替えても再取得しない
 * （＝状態は節ローカルの useState で足りる）。
 */
export type SpendingAxis = 'month' | 'year';

export const SPENDING_AXIS_OPTIONS: readonly { id: SpendingAxis; label: string }[] = [
  { id: 'month', label: '月' },
  { id: 'year', label: '年' }
];

export interface SpendingAxisConfig {
  rows: readonly (StatsMonthlySpending | StatsYearlySpending)[];
  /** recharts の dataKey。行の種別と 1 対 1 で決まる */
  dataKey: SpendingAxis;
  /** 軸の目盛り（本数が多いので詰める） */
  formatAxis: (key: string) => string;
  /** ツールチップの見出し（1 個しか出ないので省略しない） */
  formatLabel: (key: string) => string;
}

/**
 * 粒度から「どの行を・どのキーで・どう整形して出すか」を一括で決める。
 *
 * 4 つの値がばらばらに分岐すると、行だけ年次で軸ラベルは月次のまま、といった
 * 取り違えが起きる（月キーを `formatYearLabel` に渡すと `2026-08年` になる）。
 */
export function resolveSpendingAxis(
  axis: SpendingAxis,
  monthly: StatsMonthlySpending[],
  yearly: StatsYearlySpending[]
): SpendingAxisConfig {
  if (axis === 'year') {
    return {
      rows: yearly,
      dataKey: 'year',
      formatAxis: formatYearAxis,
      formatLabel: formatYearLabel
    };
  }
  return {
    rows: monthly,
    dataKey: 'month',
    formatAxis: formatMonthAxis,
    formatLabel: formatMonthLabel
  };
}
