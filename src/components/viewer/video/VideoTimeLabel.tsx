import { formatTime } from '../../../utils/formatTime';
import { FLOATING_TEXT_STRONG, FLOATING_TEXT_MUTED } from '../floatingMenuStyles';

interface Props {
  currentTime: number;
  duration: number;
}

/** 現在位置/総長の表示専用ラベル（PageNumberInput と同系統の見た目）。 */
export function VideoTimeLabel({ currentTime, duration }: Props) {
  return (
    <div className='flex items-baseline gap-1 select-none'>
      <span className={`${FLOATING_TEXT_STRONG} font-extrabold text-xl tabular-nums`}>
        {formatTime(currentTime)}
      </span>
      <span className={`${FLOATING_TEXT_MUTED} text-xs tabular-nums`}>
        / {formatTime(duration)}
      </span>
    </div>
  );
}
