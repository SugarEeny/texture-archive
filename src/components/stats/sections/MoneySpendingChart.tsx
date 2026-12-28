import { ChartFrame } from '../ChartFrame';
import { CHART_CHROME } from '../statsLabels';
import { formatCount } from '../statsFormat';
import { SectionCard } from './SectionFrame';
import { SECTION_SERIES } from './sectionPalette';
import { SPENDING_AXIS_OPTIONS, resolveSpendingAxis } from './spendingAxis';
import { formatYen } from './moneyFormat';
import type { SpendingAxis } from './spendingAxis';
import type { StatsMonthlySpending, StatsYearlySpending } from '../../../services/api';

interface MoneySpendingChartProps {
  monthly: StatsMonthlySpending[];
  yearly: StatsYearlySpending[];
  axis: SpendingAxis;
  /** 選択中の粒度を押したときは呼ばれない（PeriodSelector と同じ流儀） */
  onAxisChange: (axis: SpendingAxis) => void;
}

const CHART_HEIGHT = 220;

/**
 * 支出の推移。棒グラフにするのは「その期間にいくら使ったか」が独立した量だから
 * （折れ線は連続量に見えるので累計と取り違えられる）。
 *
 * **購入とサブスクを積み上げの 2 系列にする。** 合計だけ出すと「増えたのは買い物か固定費か」が
 * 読めず、合計を出さず 2 本並べると「その月にいくら出ていったか」が読めない。積み上げは
 * 両方を同時に満たす唯一の形。色は購入 = `spending`（sky）/ サブスク = `subscription`（violet）で、
 * 軸とツールチップは地の色に対して反転が要るので `CHART_CHROME`（テーマトークン）を使う。
 *
 * 空判定は**月次**で行う。年次は月次の畳み込みなので、月次に支出が無ければ年次にも無い。
 */
export function MoneySpendingChart({
  monthly,
  yearly,
  axis,
  onAxisChange
}: MoneySpendingChartProps) {
  const total = monthly.reduce(
    (sum, row) => (Number.isFinite(row.amount) ? sum + row.amount : sum),
    0
  );

  // 買った記録も課金も無い期間に軸だけのグラフを出さない
  if (total <= 0) return null;

  const { rows, dataKey, formatAxis, formatLabel } = resolveSpendingAxis(axis, monthly, yearly);

  return (
    <SectionCard
      title='支出の推移'
      aside={formatYen(total)}
      description='購入は購入日・サブスクは課金日で積み上げた合計'
    >
      <div className='mb-2 flex justify-end'>
        <div
          role='group'
          aria-label='集計の粒度'
          className='inline-flex gap-0.5 rounded-lg bg-muted p-0.5'
        >
          {SPENDING_AXIS_OPTIONS.map((option) => {
            const selected = option.id === axis;
            return (
              <button
                key={option.id}
                type='button'
                aria-pressed={selected}
                onClick={selected ? undefined : () => onAxisChange(option.id)}
                className={`rounded-lg px-3 py-1 text-xs transition-colors ${
                  selected
                    ? 'bg-card font-medium text-foreground shadow-raised'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      <ChartFrame height={CHART_HEIGHT}>
        {({ ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend }) => (
          <ResponsiveContainer width='100%' height='100%'>
            <BarChart data={[...rows]} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke={CHART_CHROME.grid} vertical={false} />
              <XAxis
                dataKey={dataKey}
                tickFormatter={formatAxis}
                tick={{ fill: CHART_CHROME.axis, fontSize: 11 }}
                tickLine={false}
                axisLine={{ stroke: CHART_CHROME.grid }}
              />
              <YAxis
                width={64}
                tickFormatter={(value: number) => formatYen(value)}
                tick={{ fill: CHART_CHROME.axis, fontSize: 11 }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                cursor={{ fill: CHART_CHROME.grid, fillOpacity: 0.35 }}
                contentStyle={{
                  background: CHART_CHROME.tooltipBg,
                  border: `1px solid ${CHART_CHROME.tooltipBorder}`,
                  borderRadius: 8,
                  color: CHART_CHROME.tooltipText
                }}
                labelFormatter={(label) => formatLabel(String(label))}
                formatter={(value, name, item) => [
                  `${formatYen(Number(value))}（${formatCount(countOf(item))}件）`,
                  String(name)
                ]}
              />
              <Legend
                wrapperStyle={{ fontSize: 11, color: CHART_CHROME.axis }}
                iconType='square'
                iconSize={9}
              />
              <Bar
                dataKey='purchaseAmount'
                name='購入'
                stackId='spending'
                fill={SECTION_SERIES.spending.chartColor}
                maxBarSize={48}
              />
              <Bar
                dataKey='subscriptionAmount'
                name='サブスク'
                stackId='spending'
                fill={SECTION_SERIES.subscription.chartColor}
                radius={[3, 3, 0, 0]}
                maxBarSize={48}
              />
            </BarChart>
          </ResponsiveContainer>
        )}
      </ChartFrame>
    </SectionCard>
  );
}

/**
 * ツールチップの件数。購入は `count`（PriceRecord の件数）、サブスクは
 * `subscriptionCount`（課金イベント件数）で**別の数え方**なので系列ごとに引き分ける。
 */
function countOf(item: { dataKey?: unknown; payload?: Record<string, unknown> }): number {
  const key = item.dataKey === 'subscriptionAmount' ? 'subscriptionCount' : 'count';
  return Number(item.payload?.[key] ?? 0);
}
