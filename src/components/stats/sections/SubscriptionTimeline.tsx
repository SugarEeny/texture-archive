import { SectionCard } from './SectionFrame';
import { SECTION_SERIES } from './sectionPalette';
import { subscriptionTargetLabel } from './subscriptionTarget';
import { formatMonthAxis, formatYen } from './moneyFormat';
import type { StatsContractSpan } from '../../../services/api';

interface SubscriptionTimelineProps {
  spans: StatsContractSpan[];
  /**
   * 軸の右端に置く月（`YYYY-MM`）。既定は今日。
   * **継続中の帯をどこまで伸ばすか**がこれで決まるので、引数で受けてテストから固定できるようにする。
   */
  nowMonth?: string;
}

/** 描く帯の上限。契約は実運用で増え続けるので、古いものから溢れさせる */
const MAX_ROWS = 12;

/** `once` の点と 1 ヶ月の帯に与える最低幅（%）。0 だと画面から消える */
const MIN_BAR_PERCENT = 1.5;

const CYCLE_SUFFIX: Record<StatsContractSpan['cycle'], string> = {
  monthly: '/月',
  yearly: '/年',
  once: '（1回のみ）'
};

const MONTH_KEY = /^(\d{4})-(\d{2})$/;

/** `YYYY-MM` → 通し月番号。月の引き算を素朴な文字列比較でやらないための正規化 */
function monthIndex(month: string): number | null {
  const matched = MONTH_KEY.exec(month);
  if (!matched) return null;
  const value = Number(matched[2]);
  if (value < 1 || value > 12) return null;
  return Number(matched[1]) * 12 + (value - 1);
}

function monthKey(index: number): string {
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** 浮動小数の裾（33.33333333333333%）が style 属性に出ないよう丸める */
function percent(ratio: number): string {
  return `${Math.round(ratio * 100_000) / 1_000}%`;
}

interface TimelineRow {
  key: string;
  target: string;
  span: StatsContractSpan;
  startIdx: number;
  /** 表示上の右端（継続中は軸の右端）。**終了月まで含む閉区間**として描く */
  endIdx: number;
}

/**
 * 対象ごとに固めたうえで、対象内は契約の古い順。
 * サーバーの順序を保たないのは、「同じ対象の帯が隣り合う」ことがこの図の目的そのものだから。
 */
function groupByTarget(rows: TimelineRow[]): TimelineRow[] {
  const order = new Map<string, number>();
  for (const row of rows) {
    if (!order.has(row.target)) order.set(row.target, order.size);
  }
  return [...rows].sort(
    (a, b) => (order.get(a.target) ?? 0) - (order.get(b.target) ?? 0) || a.startIdx - b.startIdx
  );
}

function buildRows(spans: StatsContractSpan[], nowMonth: string) {
  const parsed: TimelineRow[] = [];
  for (const span of spans) {
    const startIdx = monthIndex(span.startMonth);
    if (startIdx === null) continue;
    const target = `${span.targetKind}:${span.targetId}`;
    parsed.push({ key: `${target}:${span.startMonth}`, target, span, startIdx, endIdx: startIdx });
  }
  if (parsed.length === 0) return null;

  const first = parsed.reduce((min, row) => Math.min(min, row.startIdx), Number.POSITIVE_INFINITY);
  const last = parsed.reduce(
    (max, row) => Math.max(max, monthIndex(row.span.endMonth ?? '') ?? row.startIdx),
    Math.max(first, monthIndex(nowMonth) ?? first)
  );

  for (const row of parsed) {
    const ended = row.span.endMonth === null ? null : monthIndex(row.span.endMonth);
    // 終了月が開始より手前（壊れたデータ）でも帯を裏返さない
    row.endIdx = Math.max(row.startIdx, Math.min(ended ?? last, last));
  }
  return { rows: groupByTarget(parsed), first, months: last - first + 1 };
}

/**
 * 契約タイムライン（ガント）。
 *
 * **recharts を使わない。** 描くのは「いつからいつまで」という区間だけで、軸も系列も要らない。
 * 月インデックスに直して `left` / `width` を % で置けば済むぶん、遅延ロードの枠
 * （{@link ChartFrame}）ごと省ける。前例はカレンダーヒートマップと 24 時間クロック。
 *
 * 継続中の帯は右端を丸めない（＝切り落とされた形）。色を変えて区別しないのは、
 * 同じ「サブスク」の系列であることを崩さないため。
 */
export function SubscriptionTimeline({ spans, nowMonth }: SubscriptionTimelineProps) {
  const built = buildRows(spans, nowMonth ?? new Date().toISOString().slice(0, 7));
  if (!built) return null;

  const { rows, first, months } = built;
  const shown = rows.slice(0, MAX_ROWS);
  const restCount = rows.length - shown.length;

  return (
    <SectionCard
      title='契約タイムライン'
      description='間を空けて同じ対象と契約し直した場合は帯が複数本並ぶ。右端まで伸びている帯は継続中'
    >
      <ul className='space-y-1.5'>
        {shown.map((row) => (
          <li key={row.key} className='flex items-center gap-2 text-sm'>
            <span className='w-28 shrink-0 truncate text-xs' title={row.span.name}>
              {row.span.name}
            </span>
            <div className='relative h-3 min-w-0 flex-1 overflow-hidden rounded-full bg-muted'>
              <div
                data-testid='timeline-bar'
                data-target={row.target}
                data-cycle={row.span.cycle}
                data-ongoing={row.span.endMonth === null ? 'true' : 'false'}
                title={tooltipOf(row)}
                style={{
                  left: percent((row.startIdx - first) / months),
                  width: barWidth(row, months)
                }}
                className={`absolute inset-y-0 ${SECTION_SERIES.subscription.colorClass} ${
                  row.span.endMonth === null ? 'rounded-l-full' : 'rounded-full'
                }`}
              />
            </div>
          </li>
        ))}
      </ul>

      <div className='mt-2 flex justify-between text-[10px] tabular-nums text-muted-foreground'>
        <span>{formatMonthAxis(monthKey(first))}</span>
        <span>{formatMonthAxis(monthKey(first + months - 1))}</span>
      </div>

      {restCount > 0 && (
        <p className='mt-2 text-xs text-muted-foreground'>{`ほか ${restCount}件`}</p>
      )}
    </SectionCard>
  );
}

function barWidth(row: TimelineRow, months: number): string {
  // 買い切りは期間ではなく 1 回の出来事なので、長さを持たせず点として置く
  if (row.span.cycle === 'once') return percent(MIN_BAR_PERCENT / 100);
  const ratio = (row.endIdx - row.startIdx + 1) / months;
  return percent(Math.max(ratio, MIN_BAR_PERCENT / 100));
}

function tooltipOf(row: TimelineRow): string {
  const { span } = row;
  const end = span.endMonth ?? '継続中';
  const amount = `${formatYen(span.amount)}${CYCLE_SUFFIX[span.cycle]}`;
  return `${subscriptionTargetLabel(span.targetKind)}｜${span.name}｜${span.startMonth}〜${end}｜${amount}`;
}
