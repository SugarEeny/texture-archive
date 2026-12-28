import { useState } from 'react';
import { Library } from 'lucide-react';
import { formatSize } from '../../../utils/fileUtils';
import { contentTypeDrilldown } from '../../../utils/statsDrilldown';
import { CONTENT_TYPE_LABELS, contentTypeStatsLabel } from '../statsLabels';
import { formatCount, formatDuration, formatPercent, toPercent } from '../statsFormat';
import { SectionCard, SectionGroup, SectionSkeleton } from './SectionFrame';
import type { StatsContentTypeBreakdown, StatsLibrary } from '../../../services/api';

interface ContentTypeSectionProps {
  /** 蔵書の内訳。取得前・取得失敗はどちらも null */
  library: Pick<StatsLibrary, 'contentTypes' | 'totals'> | null;
  isLoading?: boolean;
  /** 403。節の存在ごと隠す */
  forbidden?: boolean;
}

/** 内訳を並べる軸。いずれも {@link StatsContentTypeBreakdown} のフィールド名と同じ */
type MetricId = 'count' | 'bytes' | 'durationMs';

const METRICS: { id: MetricId; label: string; format: (value: number) => string }[] = [
  { id: 'count', label: '作品数', format: (value) => `${formatCount(value)}件` },
  { id: 'bytes', label: '容量', format: formatSize },
  { id: 'durationMs', label: '閲覧時間', format: formatDuration }
];

const SKELETON_HEIGHT = 200;

interface BreakdownRow {
  id: string;
  name: string;
  value: number;
  colorClass: string;
}

/**
 * 選んだ指標で降順に並べ、0 の種別は落とす。
 * **表示名は表を優先し、表に無い種別（マスタで増えたもの）だけサーバーの名前を使う** —
 * 表にある種別の呼び方をページごとに変えない。
 */
function buildRows(types: StatsContentTypeBreakdown[], metric: MetricId): BreakdownRow[] {
  return types
    .map((type) => ({
      id: type.id,
      name: type.id in CONTENT_TYPE_LABELS ? contentTypeStatsLabel(type.id).label : type.name,
      value: type[metric],
      colorClass: contentTypeStatsLabel(type.id).colorClass
    }))
    .filter((row) => Number.isFinite(row.value) && row.value > 0)
    .sort((a, b) => b.value - a.value);
}

function MetricToggle({ value, onChange }: { value: MetricId; onChange: (id: MetricId) => void }) {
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

function StackedBar({ rows, total }: { rows: BreakdownRow[]; total: number }) {
  return (
    <div className='mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-muted'>
      {rows.map((row) => (
        <div
          key={row.id}
          data-testid='content-type-bar-segment'
          data-type-id={row.id}
          className={`h-full ${row.colorClass}`}
          style={{ width: `${toPercent(row.value, total)}%` }}
        />
      ))}
    </div>
  );
}

function LegendRow({
  row,
  total,
  format
}: {
  row: BreakdownRow;
  total: number;
  format: (value: number) => string;
}) {
  return (
    <li className='text-sm'>
      <a
        href={contentTypeDrilldown(row.id)}
        data-testid='content-type-legend'
        className='flex items-center gap-2.5 rounded-lg px-1 py-0.5 transition-colors hover:bg-accent'
      >
        <span
          data-testid='content-type-dot'
          className={`size-2.5 shrink-0 rounded-full ${row.colorClass}`}
        />
        <span className='min-w-0 flex-1 truncate'>{row.name}</span>
        <span className='w-20 shrink-0 text-right tabular-nums'>{format(row.value)}</span>
        <span className='w-10 shrink-0 text-right text-xs tabular-nums text-muted-foreground'>
          {formatPercent(row.value, total)}
        </span>
      </a>
    </li>
  );
}

/**
 * 種別ごとの蔵書内訳。意匠は storage の {@link ContentTypeBreakdown} と同じ
 * 「積み上げバー + 凡例」で、色は `statsLabels` の表が唯一の出どころ。
 *
 * **空のバーは出さない**。作品が 1 件も無いのか、選んだ指標だけ記録が無いのかで
 * 文言を変える（未閲覧の蔵書で「作品がまだありません」と出ると誤報になる）。
 */
export function ContentTypeSection({ library, isLoading, forbidden }: ContentTypeSectionProps) {
  const [metricId, setMetricId] = useState<MetricId>('count');

  if (forbidden) return null;
  if (isLoading && !library) return <SectionSkeleton height={SKELETON_HEIGHT} />;
  if (!library) return null;

  const metric = METRICS.find((entry) => entry.id === metricId) ?? METRICS[0];
  const total = library.totals[metric.id];
  const rows = buildRows(library.contentTypes, metric.id);
  const hasContents = library.totals.count > 0;

  return (
    <SectionGroup title='蔵書の内訳' icon={Library}>
      <SectionCard title='種別ごと' aside={total > 0 ? metric.format(total) : undefined}>
        {!hasContents ? (
          <p className='text-sm text-muted-foreground'>作品がまだありません</p>
        ) : (
          <>
            <MetricToggle value={metric.id} onChange={setMetricId} />
            {rows.length === 0 ? (
              <p className='mt-3 text-sm text-muted-foreground'>{`${metric.label}の記録がありません`}</p>
            ) : (
              <>
                <StackedBar rows={rows} total={total} />
                <ul className='mt-3 space-y-1'>
                  {rows.map((row) => (
                    <LegendRow key={row.id} row={row} total={total} format={metric.format} />
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </SectionCard>
    </SectionGroup>
  );
}
