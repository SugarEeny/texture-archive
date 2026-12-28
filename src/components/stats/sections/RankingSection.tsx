import { Trophy } from 'lucide-react';
import { formatSize } from '../../../utils/fileUtils';
import { contentDrilldown } from '../../../utils/statsDrilldown';
import { contentTypeStatsLabel } from '../statsLabels';
import { formatCount, formatDuration } from '../statsFormat';
import { SectionCard, SectionGroup, SectionSkeleton } from './SectionFrame';
import type { StatsRankingEntry, StatsRankingMetric, StatsRankings } from '../../../services/api';

interface RankingSectionProps {
  /** 取得結果。取得前・取得失敗はどちらも null */
  rankings: Pick<StatsRankings, 'entries' | 'hidden' | 'metric'> | null;
  /** 選択中の指標。取得のたびに親が投げ直すのでページ側が持つ */
  metric: StatsRankingMetric;
  onMetricChange: (metric: StatsRankingMetric) => void;
  isLoading?: boolean;
  /** 403。節の存在ごと隠す */
  forbidden?: boolean;
}

/**
 * 選ばせる指標。**price / cost-per-hour は admin 限定**なので、この節では扱わない
 * （金額は `MoneySection` が forbidden を見て畳む前提でまとまっている）。
 */
const RANKING_METRICS: { id: StatsRankingMetric; label: string }[] = [
  { id: 'time', label: '閲覧時間' },
  { id: 'count', label: '閲覧回数' },
  { id: 'bytes', label: '容量' },
  { id: 'size', label: '長さ' }
];

const SKELETON_HEIGHT = 220;

/** 「長さ」の単位は作品種別が決める。尺を持つ種別は時間、小説は文字、それ以外はページ */
const DURATION_TYPES = new Set(['video', 'audio', 'voice']);
const CHAR_TYPES = new Set(['novel']);

function formatLength(value: number, contentTypeId: string): string {
  if (DURATION_TYPES.has(contentTypeId)) return formatDuration(value);
  if (CHAR_TYPES.has(contentTypeId)) return `${formatCount(value)}文字`;
  return `${formatCount(value)}ページ`;
}

function formatValue(entry: StatsRankingEntry, metric: StatsRankingMetric): string {
  switch (metric) {
    case 'time':
      return formatDuration(entry.value);
    case 'count':
      return `${formatCount(entry.value)}回`;
    case 'bytes':
      return formatSize(entry.value);
    case 'size':
      return formatLength(entry.value, entry.contentTypeId);
    default:
      // 金額系はこの節では選ばせないが、応答のこだまが化けても素の数字だけは出す
      return formatCount(entry.value);
  }
}

function MetricToggle({
  value,
  onChange
}: {
  value: StatsRankingMetric;
  onChange: (metric: StatsRankingMetric) => void;
}) {
  return (
    <div role='group' aria-label='指標' className='inline-flex gap-0.5 rounded-lg bg-muted p-0.5'>
      {RANKING_METRICS.map((metric) => {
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

function RankingRow({
  entry,
  rank,
  metric
}: {
  entry: StatsRankingEntry;
  rank: number;
  metric: StatsRankingMetric;
}) {
  return (
    <li data-testid='ranking-row' className='text-sm'>
      <a
        href={contentDrilldown(entry.contentId)}
        className='flex items-center gap-2.5 rounded-lg px-1 py-1 transition-colors hover:bg-accent'
      >
        <span className='w-5 shrink-0 text-right text-xs tabular-nums text-muted-foreground'>
          {rank}
        </span>
        <span
          data-testid='ranking-dot'
          className={`size-2 shrink-0 rounded-full ${contentTypeStatsLabel(entry.contentTypeId).colorClass}`}
        />
        <span className='min-w-0 flex-1 truncate' title={entry.title}>
          {entry.title}
        </span>
        <span className='w-24 shrink-0 text-right tabular-nums'>{formatValue(entry, metric)}</span>
      </a>
    </li>
  );
}

/**
 * よく見た作品のランキング。
 *
 * **値の単位は応答のこだま（`rankings.metric`）に従う**。指標を押した直後は
 * 「新しい指標 + 前回のデータ」で 1 回描画されるので、押した指標で整形すると
 * 一瞬だけ嘘の単位（時間の値を「◯件」等）が出る。
 *
 * 記録が空でも節ごとは畳まない。指標を切り替えれば見つかることがあるので、
 * 切り替えは残したまま本文だけ差し替える。
 */
export function RankingSection({
  rankings,
  metric,
  onMetricChange,
  isLoading,
  forbidden
}: RankingSectionProps) {
  if (forbidden) return null;
  if (isLoading && !rankings) return <SectionSkeleton height={SKELETON_HEIGHT} />;
  if (!rankings) return null;

  const { entries, hidden } = rankings;

  return (
    <SectionGroup title='ランキング' icon={Trophy}>
      <SectionCard title='よく見た作品'>
        <MetricToggle value={metric} onChange={onMetricChange} />

        {entries.length === 0 ? (
          <p className='mt-3 text-sm text-muted-foreground'>この期間の記録はありません</p>
        ) : (
          <ol className='mt-3 space-y-0.5'>
            {entries.map((entry, index) => (
              <RankingRow
                key={entry.contentId}
                entry={entry}
                rank={index + 1}
                metric={rankings.metric}
              />
            ))}
          </ol>
        )}

        {hidden.contents > 0 && (
          <p className='mt-2 text-xs text-muted-foreground'>
            {`ほか${formatCount(hidden.contents)}件は表示できません`}
          </p>
        )}
      </SectionCard>
    </SectionGroup>
  );
}
