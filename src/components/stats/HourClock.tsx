import { formatCount } from './statsFormat';

interface HourClockProps {
  /** 0〜23 時の値。24 個に満たなければ 0 埋めし、超えた分は捨てる */
  hours: number[];
  /** ツールチップの値表記。既定は件数 */
  formatValue?: (value: number) => string;
  className?: string;
}

const HOURS = 24;

/** 6 時間ごとに目盛りを置く。24 本すべてに数字を振ると読めない */
const TICK_STEP = 6;

/**
 * 0 より大きい値に与える最低の高さ（%）。
 * 比例だけだと「ごく僅かに有る」列が 0 と見分けられなくなる。
 */
const MIN_FILL_PERCENT = 4;

function normalizeHours(hours: number[]): number[] {
  return Array.from({ length: HOURS }, (_, hour) => {
    const value = hours[hour];
    return Number.isFinite(value) && value > 0 ? value : 0;
  });
}

function fillPercent(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0;
  return Math.max(MIN_FILL_PERCENT, (value / max) * 100);
}

const defaultFormatValue = (value: number) => `${formatCount(value)}件`;

/**
 * 時間帯（0〜23 時）の分布。
 *
 * 円グラフ状の時計にはしない。24 分割の扇形は面積の比較が難しく、
 * 「何時に多いか」を読み取るだけなら 24 本の縦棒のほうが速い。
 *
 * 意匠は storage の UsageBar と同じ「`bg-muted` のトラック + パレット色の塗り」。
 * どちらもトークン/パレット由来なのでライト・ダークの両方で成立する。
 */
export function HourClock({ hours, formatValue, className }: HourClockProps) {
  const values = normalizeHours(hours);
  const max = Math.max(0, ...values);
  const format = formatValue ?? defaultFormatValue;

  return (
    <div className={className}>
      <div className='flex h-24 items-end gap-px'>
        {values.map((value, hour) => (
          <div
            key={hour}
            data-testid='hour-clock-bar'
            data-hour={hour}
            title={`${hour}時 ${format(value)}`}
            className='flex h-full flex-1 flex-col justify-end overflow-hidden rounded-[2px] bg-muted'
          >
            <div
              data-testid='hour-clock-fill'
              className='w-full rounded-[2px] bg-primary'
              style={{ height: `${fillPercent(value, max)}%` }}
            />
          </div>
        ))}
      </div>

      <div className='mt-1 flex text-[10px] text-muted-foreground'>
        {values.map((_, hour) => (
          <span key={hour} className='flex-1 text-left'>
            {hour % TICK_STEP === 0 ? `${hour}時` : ''}
          </span>
        ))}
      </div>
    </div>
  );
}
