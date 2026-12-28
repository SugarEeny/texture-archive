import { HeartPulse } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatSize } from '../../../utils/fileUtils';
import { seriesDrilldown, trashDrilldown } from '../../../utils/statsDrilldown';
import { formatCount, formatPercent, toPercent } from '../statsFormat';
import { SectionCard, SectionGroup, SectionSkeleton } from './SectionFrame';
import { SECTION_SERIES } from './sectionPalette';
import type {
  StatsHealth,
  StatsLibraryHealth,
  StatsSeriesGap,
  StatsTrash
} from '../../../services/api';

type HealthData = Pick<StatsHealth, 'health' | 'seriesGaps' | 'variantBytes' | 'trash'>;

interface HealthSectionProps {
  health: HealthData | null;
  isLoading?: boolean;
  error?: string | null;
  forbidden?: boolean;
}

/** 欠落の並び。率が高くなりやすい順ではなく「直す優先度」の順に固定する */
const METADATA_ROWS: { key: keyof Omit<StatsLibraryHealth, 'total'>; label: string }[] = [
  { key: 'untagged', label: '未タグ' },
  { key: 'unrated', label: '未評価' },
  { key: 'missingThumbnail', label: 'サムネイル欠落' },
  { key: 'noSeries', label: 'シリーズ未設定' }
];

/** 欠番をそのまま並べると桁あふれするので、先頭だけ出して残りは件数で伝える */
const MISSING_PREVIEW = 8;

/**
 * 蔵書の健全性の節。メタデータの欠落・シリーズの巻抜け・バリアントの重複容量・ゴミ箱。
 *
 * ## 可視性
 * ゴミ箱の**作品別明細は admin にしか返ってこない**（`server/routes/stats/health.ts`）。
 * `trash.contents` が undefined でも合計だけで描けること。合計（件数・容量）は
 * 全ユーザーに返る数字なので出してよい。
 *
 * ## リンク
 * 巻抜け → シリーズの一覧 / ゴミ箱 → ゴミ箱の一覧のみ。
 * 「未タグ」「未評価」は同じ母集団を表せる既存フィルタが無いためリンクを張らない
 * （理由は `utils/statsDrilldown.ts` の JSDoc）。
 */
export function HealthSection({
  health,
  isLoading = false,
  error = null,
  forbidden = false
}: HealthSectionProps) {
  if (forbidden) return null;
  if (health) return hasContent(health) ? <HealthBody health={health} /> : null;
  if (isLoading) return <SectionSkeleton height={180} />;
  if (error) {
    return (
      <p className='rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground'>
        {error}
      </p>
    );
  }
  return null;
}

/** 蔵書もゴミ箱も空なら 0 だけのカードが並ぶので節ごと畳む */
function hasContent(data: HealthData): boolean {
  return (
    data.health.total > 0 ||
    data.seriesGaps.length > 0 ||
    data.variantBytes > 0 ||
    data.trash.count > 0
  );
}

function HealthBody({ health }: { health: HealthData }) {
  const { health: metadata, seriesGaps, variantBytes, trash } = health;

  return (
    <SectionGroup
      title='蔵書の健全性'
      icon={HeartPulse}
      note={`本体 ${formatCount(metadata.total)}件`}
    >
      {metadata.total > 0 && <MetadataCard metadata={metadata} />}
      {seriesGaps.length > 0 && <SeriesGapCard gaps={seriesGaps} />}
      {(variantBytes > 0 || trash.count > 0) && (
        <div className='grid grid-cols-1 gap-3 lg:grid-cols-2'>
          {variantBytes > 0 && (
            <SectionCard title='バリアントの重複容量' description='本体とは別に持っている版のぶん'>
              <p className='text-xl leading-tight font-semibold tabular-nums'>
                {formatSize(variantBytes)}
              </p>
            </SectionCard>
          )}
          {trash.count > 0 && <TrashCard trash={trash} />}
        </div>
      )}
    </SectionGroup>
  );
}

function MetadataCard({ metadata }: { metadata: StatsLibraryHealth }) {
  const rows = METADATA_ROWS.map((row) => ({ ...row, value: metadata[row.key] }));
  const hasGap = rows.some((row) => row.value > 0);

  return (
    <SectionCard title='メタデータの欠落' description='本体の作品に対する割合'>
      {hasGap ? (
        <ul className='space-y-1.5'>
          {rows.map((row) => (
            <li key={row.key} className='flex items-center gap-3 text-sm'>
              <span className='min-w-0 flex-1 truncate'>{row.label}</span>
              <div className='hidden h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-muted sm:block'>
                <div
                  data-testid='health-bar-fill'
                  className={`h-full ${SECTION_SERIES.attention.colorClass}`}
                  style={{ width: `${toPercent(row.value, metadata.total)}%` }}
                />
              </div>
              <span className='w-16 shrink-0 text-right tabular-nums'>{`${formatCount(row.value)}件`}</span>
              <span className='w-12 shrink-0 text-right text-xs tabular-nums text-muted-foreground'>
                {formatPercent(row.value, metadata.total)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className='text-sm text-muted-foreground'>欠落はありません</p>
      )}
    </SectionCard>
  );
}

function SeriesGapCard({ gaps }: { gaps: StatsSeriesGap[] }) {
  return (
    <SectionCard title='シリーズの巻抜け' description='持っている巻の範囲で欠けている番号'>
      <ul className='space-y-1.5'>
        {gaps.map((gap) => (
          <li key={gap.seriesId} className='flex items-center gap-3 text-sm'>
            <Link
              to={seriesDrilldown(gap.seriesId)}
              className='min-w-0 flex-1 truncate hover:underline'
              title={gap.title}
            >
              {gap.title}
            </Link>
            <span className='hidden w-20 shrink-0 text-right text-xs tabular-nums text-muted-foreground sm:block'>
              {`${gap.from}〜${gap.to}巻`}
            </span>
            <span className='w-40 shrink-0 truncate text-right text-xs tabular-nums'>
              {formatMissing(gap.missing)}
            </span>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

function TrashCard({ trash }: { trash: StatsTrash }) {
  // 非 admin には明細が返らない（削除済み作品のタイトルが漏れるため）
  const contents = trash.contents ?? [];

  return (
    <SectionCard
      title='ゴミ箱'
      aside={formatSize(trash.bytes)}
      description={`${formatCount(trash.count)}件が削除待ち`}
    >
      {contents.length > 0 && (
        <ul className='mb-3 space-y-1.5'>
          {contents.map((content) => (
            <li
              key={content.id}
              data-testid='trash-content-row'
              className='flex items-center gap-3 text-sm'
            >
              <span className='min-w-0 flex-1 truncate' title={content.title}>
                {content.title}
              </span>
              {/* 削除日は判断に使わないので、狭い画面ではタイトルへ幅を譲る */}
              <span className='hidden w-24 shrink-0 text-right text-xs tabular-nums text-muted-foreground sm:block'>
                {formatDeletedAt(content.deletedAt)}
              </span>
              <span className='w-20 shrink-0 text-right tabular-nums'>
                {formatSize(content.bytes)}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Link
        to={trashDrilldown()}
        className='inline-block rounded-sm border border-border px-3 py-1.5 text-xs hover:bg-accent'
      >
        ゴミ箱を開く
      </Link>
    </SectionCard>
  );
}

/** `2, 4巻` / 多いときは `1, 2, …, 8巻 ほか4件` */
function formatMissing(missing: number[]): string {
  const head = missing.slice(0, MISSING_PREVIEW).join(', ');
  const rest = missing.length - MISSING_PREVIEW;
  return rest > 0 ? `${head}巻 ほか${formatCount(rest)}件` : `${head}巻`;
}

/** 削除日。時刻まで出しても判断に使わないので日付だけに落とす */
function formatDeletedAt(deletedAt: string): string {
  const time = new Date(deletedAt).getTime();
  if (!Number.isFinite(time)) return '';
  return new Date(time).toLocaleDateString('ja-JP');
}
