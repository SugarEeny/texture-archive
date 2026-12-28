/**
 * A/B 端点1つ分の時刻表示 + 微調整ステッパー [−][+]。動画・音声ビューアー共用。
 * まだどこにも配線しない（配線は第12・13段）。
 */
import { Minus, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatLoopTime } from '../../utils/loopRange';
import { FLOATING_DIVIDER, FLOATING_HOVER, FLOATING_ICON } from './floatingMenuStyles';

interface Props {
  label: 'A' | 'B';
  seconds: number;
  onNudge: (dir: -1 | 1) => void;
  /** aria-label に使う刻みの呼び名。動画 = '1 コマ' / 音声 = '0.1 秒' */
  stepLabel: string;
  tone?: 'floating' | 'surface';
}

const EYEBROW = 'text-[11px] font-bold uppercase tracking-[0.08em] text-primary';

/** A/B 端点の eyebrow + 時刻 + [−][+] ステッパー */
export function ViewerLoopEdgeField({
  label,
  seconds,
  onNudge,
  stepLabel,
  tone = 'floating'
}: Props) {
  const stepperClass = cn(
    'flex size-6 items-center justify-center rounded-lg border transition-colors',
    tone === 'surface'
      ? 'border-border-strong text-foreground hover:bg-accent'
      : `${FLOATING_DIVIDER} ${FLOATING_ICON} ${FLOATING_HOVER}`
  );

  return (
    <div className='flex items-center gap-3'>
      <div className='flex items-center gap-2'>
        <span className={EYEBROW}>{label}</span>
        <span className='text-xs font-medium tabular-nums'>{formatLoopTime(seconds)}</span>
      </div>
      <div className='flex items-center gap-1'>
        <button
          type='button'
          aria-label={`${label} を ${stepLabel} 戻す`}
          onClick={() => onNudge(-1)}
          className={stepperClass}
        >
          <Minus className='size-3' />
        </button>
        <button
          type='button'
          aria-label={`${label} を ${stepLabel} 進める`}
          onClick={() => onNudge(1)}
          className={stepperClass}
        >
          <Plus className='size-3' />
        </button>
      </div>
    </div>
  );
}
