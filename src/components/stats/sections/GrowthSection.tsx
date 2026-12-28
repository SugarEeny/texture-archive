import { useState } from 'react';
import { TrendingUp } from 'lucide-react';
import { formatSize } from '../../../utils/fileUtils';
import { ChartFrame } from '../ChartFrame';
import { CHART_CHROME } from '../statsLabels';
import { formatCount } from '../statsFormat';
import { SectionCard, SectionGroup, SectionSkeleton } from './SectionFrame';
import { SECTION_SERIES } from './sectionPalette';
import { formatMonthAxis, formatMonthLabel } from './moneyFormat';
import type { StatsGrowthPoint, StatsLibrary } from '../../../services/api';

interface GrowthSectionProps {
  /** 蔵書の成長。取得前・取得失敗はどちらも null */
  library: Pick<StatsLibrary, 'growth'> | null;
  isLoading?: boolean;
  /** 403。節の存在ごと隠す */
  forbidden?: boolean;
}

/** 件数で見るか容量で見るか。同じ月でも「安い小説を大量に」と「動画を数本」で形が変わる */
type GrowthMetric = 'count' | 'bytes';

const METRICS: { id: GrowthMetric; label: string; format: (value: number) => string }[] = [
  { id: 'count', label: '件数', format: (value) => `${formatCount(value)}件` },
  { id: 'bytes', label: '容量', format: formatSize }
];

const CHART_HEIGHT = 220;
const SKELETON_HEIGHT = 260;

interface GrowthRow {
  month: string;
  total: number;
  added: number;
}

function buildRows(growth: StatsGrowthPoint[], metric: GrowthMetric): GrowthRow[] {
  return growth.map((point) => ({
    month: point.month,
    total: metric === 'bytes' ? point.totalBytes : point.total,
    added: metric === 'bytes' ? point.addedBytes : point.added
  }));
}

function MetricToggle({
  value,
  onChange
}: {
  value: GrowthMetric;
  onChange: (id: GrowthMetric) => void;
}) {
  return (
    <div role='group' aria-label='指標' className='inline-flex gap-0.5 rounded-lg bg-muted p-0.5'>
      {METRICS.map((metric) => {
        const selected = metric.id === value;
        return (
          <button
            key={metric.id}
            type='button'
            aria-pressed={selected}
            onClick={selected ? undefined : () => onChange(metric.id)}
            className={`rounded-lg px-2.5 py-1 text-xs whitespace-nowrap transition-colors ${
              selected
                ? 'bg-card font-medium text-foreground shadow-raised'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground'
            }`}
          >
            {metric.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * 累計の面グラフ。棒（月の増加）ではなく面（累計）にするのは、
 * 蔵書は減らない前提の量で「どこで一気に増えたか」を傾きで読ませたいから。
 */
function GrowthChart({ rows, format }: { rows: GrowthRow[]; format: (value: number) => string }) {
  return (
    <ChartFrame height={CHART_HEIGHT} className='mt-3'>
      {({ ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip }) => (
        <ResponsiveContainer width='100%' height='100%'>
          <AreaChart data={rows} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={CHART_CHROME.grid} vertical={false} />
            <XAxis
              dataKey='month'
              tickFormatter={formatMonthAxis}
              tick={{ fill: CHART_CHROME.axis, fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: CHART_CHROME.grid }}
            />
            <YAxis
              width={64}
              tickFormatter={(value: number) => format(value)}
              tick={{ fill: CHART_CHROME.axis, fontSize: 11 }}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              cursor={{ stroke: CHART_CHROME.grid }}
              contentStyle={{
                background: CHART_CHROME.tooltipBg,
                border: `1px solid ${CHART_CHROME.tooltipBorder}`,
                borderRadius: 8,
                color: CHART_CHROME.tooltipText
              }}
              labelFormatter={(label) => formatMonthLabel(String(label))}
              formatter={(value, _name, item) => [
                `${format(Number(value))}（+${format(Number(item?.payload?.added ?? 0))}）`,
                '累計'
              ]}
            />
            <Area
              dataKey='total'
              stroke={SECTION_SERIES.spending.chartColor}
              fill={SECTION_SERIES.spending.chartColor}
              fillOpacity={0.2}
              strokeWidth={2}
              // 1 点しか無い月は線が引けないので、点を出さないと何も見えなくなる
              dot={rows.length === 1}
            />
          </AreaChart>
        </ResponsiveContainer>
      )}
    </ChartFrame>
  );
}

/**
 * 蔵書の成長。**累計は最後の月の値、増加は期間内の合算**を出す
 * （累計は蔵書の最初から数え続けるので、期間で切っても数え直さない）。
 *
 * 記録が無いときはグラフ枠ごと出さない。空配列で枠だけ描くと軸しか無いグラフになり、
 * 「読み込み中なのか、データが無いのか」が見分けられなくなる。
 *
 * 系列色は 1 本なので主役色（sky）を `sectionPalette` から取る。軸・グリッド・ツールチップは
 * 地の色に対して反転が要るので `CHART_CHROME`（テーマトークン）を使う。
 */
export function GrowthSection({ library, isLoading, forbidden }: GrowthSectionProps) {
  const [metricId, setMetricId] = useState<GrowthMetric>('count');

  if (forbidden) return null;
  if (isLoading && !library) return <SectionSkeleton height={SKELETON_HEIGHT} />;
  if (!library) return null;

  const metric = METRICS.find((entry) => entry.id === metricId) ?? METRICS[0];
  const rows = buildRows(library.growth, metric.id);
  const latest = rows.length > 0 ? rows[rows.length - 1].total : 0;
  const added = rows.reduce((sum, row) => sum + row.added, 0);

  return (
    <SectionGroup title='蔵書の推移' icon={TrendingUp}>
      <SectionCard title='月別の増え方'>
        {rows.length === 0 ? (
          <p className='text-sm text-muted-foreground'>作品がまだありません</p>
        ) : (
          <>
            <div className='flex flex-wrap items-center gap-x-4 gap-y-2'>
              <MetricToggle value={metric.id} onChange={setMetricId} />
              <span className='text-sm tabular-nums'>{`累計 ${metric.format(latest)}`}</span>
              <span className='text-sm tabular-nums text-muted-foreground'>
                {`増加 +${metric.format(added)}`}
              </span>
            </div>
            <GrowthChart rows={rows} format={metric.format} />
          </>
        )}
      </SectionCard>
    </SectionGroup>
  );
}
