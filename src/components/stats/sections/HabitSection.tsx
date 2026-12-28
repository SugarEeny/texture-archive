import { useMemo } from 'react';
import { CalendarDays } from 'lucide-react';
import { CalendarHeatmap } from '../CalendarHeatmap';
import type { HeatmapDay } from '../CalendarHeatmap';
import { HourClock } from '../HourClock';
import { formatCount, formatDuration } from '../statsFormat';
import { SectionCard, SectionGroup, SectionSkeleton } from './SectionFrame';
import type { StatsActivity, StatsActivityBucket } from '../../../services/api';

interface HabitSectionProps {
  /** granularity=day の集計。連続日数もここに乗る */
  daily: Pick<StatsActivity, 'buckets' | 'streak'> | null;
  /** granularity=hour の集計 */
  hourly: Pick<StatsActivity, 'buckets'> | null;
  /** granularity=weekdayHour の集計 */
  weekdayHourly: Pick<StatsActivity, 'buckets'> | null;
  isLoading?: boolean;
  /** 403。節の存在ごと隠す */
  forbidden?: boolean;
}

const HOURS_PER_DAY = 24;
const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

/** サーバーが返すキーの書式（day=`YYYY-MM-DD` / hour=`00`〜`23` / weekdayHour=`3-21`） */
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const HOUR_KEY = /^\d{1,2}$/;
const WEEKDAY_HOUR_KEY = /^(\d)-(\d{1,2})$/;

const SKELETON_HEIGHT = 200;

/** 6 時間ごとに目盛りを置く（HourClock と同じ刻み） */
const TICK_STEP = 6;

/** ラベル列（w-4）+ セル間隔（3px）ぶん。時刻の目盛りを格子の左端に合わせる */
const GRID_LABEL_OFFSET = 'pl-[19px]';

/**
 * 濃淡 5 段階。{@link CalendarHeatmap} と同じ緑の梯子を使う —
 * 同じ節に並ぶ 2 つの図で濃さの意味が変わると読み替えが要る。
 */
const LEVEL_CLASS = [
  'bg-muted',
  'bg-emerald-500/25',
  'bg-emerald-500/50',
  'bg-emerald-500/75',
  'bg-emerald-500'
];

function safeMs(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** 0 は 0 段目、正の値は最大値との比で 1〜4 段目 */
function levelOf(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((value / max) * 4)));
}

function buildDays(buckets: StatsActivityBucket[]): HeatmapDay[] {
  return buckets
    .filter((bucket) => DAY_KEY.test(bucket.key))
    .map((bucket) => ({ date: bucket.key, value: safeMs(bucket.activeMs) }));
}

/** 記録が 1 件も読めなければ null（= 時計ごと出さない） */
function buildHours(buckets: StatsActivityBucket[]): number[] | null {
  const hours = new Array<number>(HOURS_PER_DAY).fill(0);
  let found = false;
  for (const bucket of buckets) {
    if (!HOUR_KEY.test(bucket.key)) continue;
    const hour = Number(bucket.key);
    if (hour >= HOURS_PER_DAY) continue;
    hours[hour] += safeMs(bucket.activeMs);
    found = true;
  }
  return found ? hours : null;
}

/** 7 行 × 24 列。読めないキーは捨てる（1 件混ざっただけで格子が崩れないように） */
function buildWeekdayHours(buckets: StatsActivityBucket[]): number[][] | null {
  const grid = WEEKDAYS.map(() => new Array<number>(HOURS_PER_DAY).fill(0));
  let found = false;
  for (const bucket of buckets) {
    const matched = WEEKDAY_HOUR_KEY.exec(bucket.key);
    if (!matched) continue;
    const weekday = Number(matched[1]);
    const hour = Number(matched[2]);
    if (weekday >= WEEKDAYS.length || hour >= HOURS_PER_DAY) continue;
    grid[weekday][hour] += safeMs(bucket.activeMs);
    found = true;
  }
  return found ? grid : null;
}

function StreakList({ streak }: { streak: StatsActivity['streak'] }) {
  return (
    <dl className='mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground'>
      <div className='flex items-baseline gap-1.5'>
        <dt>連続</dt>
        <dd className='tabular-nums text-foreground'>{`${formatCount(streak.current)}日`}</dd>
      </div>
      <div className='flex items-baseline gap-1.5'>
        <dt>最長</dt>
        <dd className='tabular-nums text-foreground'>{`${formatCount(streak.longest)}日`}</dd>
      </div>
      {streak.lastDay && (
        <div className='flex items-baseline gap-1.5'>
          <dt>最終閲覧</dt>
          <dd className='tabular-nums'>{streak.lastDay}</dd>
        </div>
      )}
    </dl>
  );
}

/**
 * 曜日 × 時間帯。ヒートマップと同じ濃淡で「いつ読んでいるか」を面で見せる。
 * 段は**格子全体の最大値**に対する比で刻む（行ごとに正規化すると、
 * ほとんど見ていない曜日が濃く塗られて誤読を招く）。
 */
function WeekdayHourGrid({ grid }: { grid: number[][] }) {
  const max = Math.max(0, ...grid.flat());

  return (
    <div className='overflow-x-auto'>
      <div className='min-w-[320px]'>
        <div className='space-y-[3px]'>
          {grid.map((hours, weekday) => (
            <div key={WEEKDAYS[weekday]} className='flex items-center gap-[3px]'>
              <span className='w-4 shrink-0 text-[10px] text-muted-foreground'>
                {WEEKDAYS[weekday]}
              </span>
              {hours.map((value, hour) => {
                const level = levelOf(value, max);
                return (
                  <div
                    key={hour}
                    data-testid='weekday-hour-cell'
                    data-level={String(level)}
                    title={`${WEEKDAYS[weekday]}曜 ${hour}時 ${formatDuration(value)}`}
                    className={`h-3 min-w-0 flex-1 rounded-[2px] ${LEVEL_CLASS[level]}`}
                  />
                );
              })}
            </div>
          ))}
        </div>

        <div className={`mt-1 flex text-[10px] text-muted-foreground ${GRID_LABEL_OFFSET}`}>
          {Array.from({ length: HOURS_PER_DAY }, (_, hour) => (
            <span key={hour} className='flex-1 text-left'>
              {hour % TICK_STEP === 0 ? `${hour}時` : ''}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * 閲覧の習慣。日別 / 時間帯 / 曜日×時間帯の 3 つの見方を並べる。
 *
 * **記録がまったく無ければ節ごと消す**。閲覧サマリーが既に「記録がありません」を出すので、
 * ここで同じ意味の空メッセージを重ねても画面が伸びるだけ（storage の OrphanWarning と同じ）。
 * 一部だけ記録がある場合は、読める内訳だけを出す。
 */
export function HabitSection({
  daily,
  hourly,
  weekdayHourly,
  isLoading,
  forbidden
}: HabitSectionProps) {
  // **派生配列は必ず useMemo に包む**。毎レンダー新しい配列を返すと、下流の
  // CalendarHeatmap 側の useMemo（全日数ぶんのセル生成）が常にミスして、
  // ランキングの指標を切り替えただけで日別ヒートマップ全体が作り直される
  const days = useMemo(() => buildDays(daily?.buckets ?? []), [daily?.buckets]);
  const hours = useMemo(() => buildHours(hourly?.buckets ?? []), [hourly?.buckets]);
  const grid = useMemo(
    () => buildWeekdayHours(weekdayHourly?.buckets ?? []),
    [weekdayHourly?.buckets]
  );

  if (forbidden) return null;
  if (isLoading && !daily && !hourly && !weekdayHourly) {
    return <SectionSkeleton height={SKELETON_HEIGHT} />;
  }
  if (days.length === 0 && !hours && !grid) return null;

  return (
    <SectionGroup title='閲覧の習慣' icon={CalendarDays}>
      {days.length > 0 && daily && (
        <SectionCard title='日別の閲覧時間'>
          <CalendarHeatmap days={days} formatValue={formatDuration} />
          <StreakList streak={daily.streak} />
        </SectionCard>
      )}

      {hours && (
        <SectionCard title='時間帯' description='どの時間に見ているか'>
          <HourClock hours={hours} formatValue={formatDuration} />
        </SectionCard>
      )}

      {grid && (
        <SectionCard title='曜日×時間帯'>
          <WeekdayHourGrid grid={grid} />
        </SectionCard>
      )}
    </SectionGroup>
  );
}
