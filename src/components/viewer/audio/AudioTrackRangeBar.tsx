import { formatTime } from '../../../utils/formatTime';
import { trackRangePercents } from './audioTrackRange';

interface Props {
  startMs: number;
  endMs: number | null;
  durationMs: number | null;
  playheadMs: number | null;
  trackTitle: string;
}

/** トラック全体の中で、しおりの範囲と今の再生位置がどこにあるかを示すミニバー。長さ不明なら描かない。 */
export function AudioTrackRangeBar({ startMs, endMs, durationMs, playheadMs, trackTitle }: Props) {
  const pct = trackRangePercents(startMs, endMs, durationMs, playheadMs);
  if (!pct || durationMs == null) return null;
  const rangeLabel =
    endMs == null
      ? formatTime(startMs / 1000)
      : `${formatTime(startMs / 1000)} – ${formatTime(endMs / 1000)}`;
  return (
    <div className='flex flex-col gap-2 rounded-lg bg-muted p-3'>
      <div className='flex items-baseline justify-between gap-2 text-xs'>
        <span className='min-w-0 truncate font-semibold'>{trackTitle}</span>
        <span className='shrink-0 text-muted-foreground tabular-nums'>
          {formatTime(durationMs / 1000)}
        </span>
      </div>
      <div className='relative h-1.5 rounded-full bg-border'>
        {pct.widthPct > 0 ? (
          <div
            data-testid='track-range'
            className='absolute inset-y-0 rounded-full bg-primary'
            style={{ left: `${pct.startPct}%`, width: `${pct.widthPct}%` }}
          />
        ) : (
          <div
            data-testid='track-point'
            className='absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary'
            style={{ left: `${pct.startPct}%` }}
          />
        )}
        {pct.playheadPct != null && (
          <div
            data-testid='track-playhead'
            className='absolute -top-1 h-3.5 w-0.5 -translate-x-1/2 rounded-full bg-foreground'
            style={{ left: `${pct.playheadPct}%` }}
          />
        )}
      </div>
      <div className='flex justify-between text-[11px] text-muted-foreground tabular-nums'>
        <span>0:00</span>
        <span>{rangeLabel}</span>
        <span>{formatTime(durationMs / 1000)}</span>
      </div>
    </div>
  );
}
