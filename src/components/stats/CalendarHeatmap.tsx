import { useMemo } from 'react';
import { formatCount } from './statsFormat';

export interface HeatmapDay {
  /** `YYYY-MM-DD`。時刻を含む文字列は受け付けない（日境界はサーバー側の設定で決まるため） */
  date: string;
  value: number;
}

interface CalendarHeatmapProps {
  days: HeatmapDay[];
  /** ツールチップの値表記。既定は件数 */
  formatValue?: (value: number) => string;
  className?: string;
}

const DAY_MS = 86_400_000;

/**
 * 描画する最大日数（約3年）。壊れた日付が 1 件混ざっただけでセルが数万個になるのを防ぐ。
 * 超える場合は**新しい側**を残す（統計は直近を見るものなので）。
 */
const MAX_DAYS = 1100;

/**
 * 濃淡 5 段階。0 は凹み面のトークン、1〜4 は 1 色の不透明度で刻む。
 * 不透明度は `color-mix(… , transparent)` に落ちるので、下地の色（ライト=ほぼ白 /
 * ダーク=ほぼ黒）に馴染む。ライトでは薄緑〜濃緑、ダークでは暗緑〜鮮緑になり、
 * どちらのテーマでも 5 段が潰れない。
 */
const LEVEL_CLASS = [
  'bg-muted',
  'bg-emerald-500/25',
  'bg-emerald-500/50',
  'bg-emerald-500/75',
  'bg-emerald-500'
];

interface HeatmapCell {
  date: string | null;
  /** null = 記録の無い日、または週頭を揃えるための余白 */
  level: number | null;
  title?: string;
}

function parseDay(date: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const ms = Date.parse(`${date}T00:00:00.000Z`);
  return Number.isFinite(ms) ? ms : null;
}

/** 0 は 0 段目、正の値は最大値との比で 1〜4 段目 */
function levelOf(value: number, max: number): number {
  if (!Number.isFinite(value) || value <= 0 || max <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((value / max) * 4)));
}

function buildCells(days: HeatmapDay[], formatValue: (value: number) => string): HeatmapCell[] {
  // max と日付の範囲を同じ1周で求める。`Math.max(...stamps)` のスプレッド集計は
  // 要素数が増えると throw し得るうえ、MAX_DAYS のクランプより先に全件を展開してしまう
  const byDate = new Map<number, number>();
  let max = 0;
  let minMs = Number.POSITIVE_INFINITY;
  let maxMs = Number.NEGATIVE_INFINITY;
  for (const day of days) {
    const ms = parseDay(day.date);
    if (ms === null) continue;
    const value = Number.isFinite(day.value) ? day.value : 0;
    byDate.set(ms, value);
    if (value > max) max = value;
    if (ms < minMs) minMs = ms;
    if (ms > maxMs) maxMs = ms;
  }
  if (byDate.size === 0) return [];

  const last = maxMs;
  const first = Math.max(minMs, last - MAX_DAYS * DAY_MS);

  const cells: HeatmapCell[] = [];
  // 週の列を曜日で揃える。UTC で日を刻むのでプロセスの TZ に左右されない
  for (let i = 0; i < new Date(first).getUTCDay(); i += 1) {
    cells.push({ date: null, level: null });
  }
  for (let ms = first; ms <= last; ms += DAY_MS) {
    const date = new Date(ms).toISOString().slice(0, 10);
    const value = byDate.get(ms);
    if (value === undefined) {
      cells.push({ date, level: null, title: `${date} 記録なし` });
    } else {
      cells.push({ date, level: levelOf(value, max), title: `${date} ${formatValue(value)}` });
    }
  }
  return cells;
}

const defaultFormatValue = (value: number) => `${formatCount(value)}件`;

/**
 * 日別の活動量を GitHub の「草」の形で出す。
 *
 * recharts にヒートマップは無いので div グリッドで描く。列 = 週 / 行 = 曜日（日曜始まり）で、
 * `grid-flow-col` に 7 行を流すだけで週が縦に積み上がる。
 *
 * **空の日と値 0 の日を区別する**: 0 は `bg-muted` の 1 マスとして必ず見え、
 * 記録の無い日と週頭の余白は塗らない。
 */
export function CalendarHeatmap({ days, formatValue, className }: CalendarHeatmapProps) {
  const format = formatValue ?? defaultFormatValue;
  const cells = useMemo(() => buildCells(days, format), [days, format]);

  return (
    <div className={className}>
      <div className='overflow-x-auto'>
        <div className='grid grid-flow-col grid-rows-7 gap-[3px]'>
          {cells.map((cell, index) => (
            <div
              key={cell.date ?? `pad-${index}`}
              data-testid='heatmap-cell'
              data-date={cell.date ?? undefined}
              data-level={cell.level === null ? 'empty' : String(cell.level)}
              title={cell.title}
              className={`size-3 rounded-[2px] ${
                cell.level === null ? 'bg-transparent' : LEVEL_CLASS[cell.level]
              }`}
            />
          ))}
        </div>
      </div>

      <div className='mt-2 flex items-center justify-end gap-1 text-xs text-muted-foreground'>
        <span>少</span>
        {LEVEL_CLASS.map((colorClass) => (
          <span key={colorClass} className={`size-3 rounded-[2px] ${colorClass}`} />
        ))}
        <span>多</span>
      </div>
    </div>
  );
}
