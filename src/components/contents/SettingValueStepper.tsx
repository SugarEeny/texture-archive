import { Minus, Plus } from 'lucide-react';
import { Button } from '../ui/button';

interface Props {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
  /** 現在の画面が属するティアであることを示すバッジ */
  current?: boolean;
}

/** −/＋ で数値を刻む行。作品一覧の列数・カード幅で共用する */
export function SettingValueStepper({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
  current
}: Props) {
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  return (
    <div
      role='group'
      aria-label={label}
      className='flex items-center justify-between gap-4 rounded-xl border border-border p-3'
    >
      <div className='flex items-center gap-2'>
        <span className='text-sm font-medium'>{label}</span>
        {current && (
          <span className='rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground'>
            現在の画面
          </span>
        )}
      </div>
      <div className='flex items-center gap-2'>
        <Button
          type='button'
          variant='outline'
          size='icon'
          aria-label={`${label}を減らす`}
          disabled={value <= min}
          onClick={() => onChange(clamp(value - step))}
        >
          <Minus className='h-4 w-4' />
        </Button>
        <span className='w-16 text-center text-sm tabular-nums'>
          {value}
          {unit}
        </span>
        <Button
          type='button'
          variant='outline'
          size='icon'
          aria-label={`${label}を増やす`}
          disabled={value >= max}
          onClick={() => onChange(clamp(value + step))}
        >
          <Plus className='h-4 w-4' />
        </Button>
      </div>
    </div>
  );
}
