/**
 * 音声の区間調整で、動画のコマ対の代わりに出す行。A 端・B 端の時刻と [−][+]、右に刻みの切り替え。
 */
import { Minus, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { NUDGE_STEPS, type NudgeStep } from '@/hooks/viewer/useLoopDetailDraft';
import { formatPreciseTime, type LoopDraft } from '@/utils/loopDraft';

interface Props {
  draft: LoopDraft;
  step: NudgeStep;
  onStepChange: (s: NudgeStep) => void;
  onNudge: (edge: 'a' | 'b', dir: -1 | 1) => void;
}

const STEPPER =
  'flex size-7 items-center justify-center rounded-lg border border-border-strong text-foreground transition-colors hover:bg-accent';

function EdgeStepper({
  edge,
  seconds,
  step,
  onNudge
}: {
  edge: 'a' | 'b';
  seconds: number;
  step: NudgeStep;
  onNudge: (edge: 'a' | 'b', dir: -1 | 1) => void;
}) {
  const name = edge === 'a' ? 'A 端' : 'B 端';
  return (
    <div className='flex items-center gap-2'>
      <span className='text-[11px] font-bold tracking-[0.08em] text-primary'>{name}</span>
      <span className='text-sm font-medium tabular-nums'>{formatPreciseTime(seconds)}</span>
      <button
        type='button'
        aria-label={`${name}を ${step} 秒戻す`}
        className={STEPPER}
        onClick={() => onNudge(edge, -1)}
      >
        <Minus className='size-3' />
      </button>
      <button
        type='button'
        aria-label={`${name}を ${step} 秒進める`}
        className={STEPPER}
        onClick={() => onNudge(edge, 1)}
      >
        <Plus className='size-3' />
      </button>
    </div>
  );
}

export function LoopTimeStepperRow({ draft, step, onStepChange, onNudge }: Props) {
  return (
    <div className='flex flex-wrap items-center gap-x-6 gap-y-2'>
      <EdgeStepper edge='a' seconds={draft.a} step={step} onNudge={onNudge} />
      <EdgeStepper edge='b' seconds={draft.b} step={step} onNudge={onNudge} />
      <div role='radiogroup' aria-label='刻み' className='ml-auto flex gap-1'>
        {NUDGE_STEPS.map((s) => (
          <button
            key={s}
            type='button'
            role='radio'
            aria-checked={s === step}
            className={cn(
              'rounded-lg px-2.5 py-1 text-xs transition-colors',
              s === step
                ? 'bg-primary-soft text-primary'
                : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
            )}
            onClick={() => onStepChange(s)}
          >
            {s} 秒
          </button>
        ))}
      </div>
    </div>
  );
}
