import { Minus, Plus } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Slider } from '../ui/slider';

// 既定の溝（bg-muted）はダークのカードとほぼ同じ明るさで見えないので、枠を付けて輪郭を出す
const TRACK_OUTLINE =
  '[&_[data-slot=slider-track]]:border [&_[data-slot=slider-track]]:border-muted-foreground';

const NUMBER_INPUT =
  'w-16 text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none';

interface Props {
  label: string;
  description?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (v: number) => void;
}

/** 数値の設定行。1 行目 = 名前と [−][数値][+]、2 行目 = 全幅のスライダー。範囲外は端に丸める */
export function SliderNumberField({
  label,
  description,
  value,
  min,
  max,
  step,
  unit,
  onChange
}: Props) {
  const digits = step < 1 ? 1 : 0;
  const clamp = (v: number) =>
    Number.isNaN(v) ? min : Number(Math.min(max, Math.max(min, v)).toFixed(digits));
  const set = (v: number) => onChange(clamp(v));

  return (
    <div data-setting={label} className='space-y-3'>
      <div className='flex items-center justify-between gap-3'>
        <div className='min-w-0'>
          <p data-setting-label className='text-base font-medium'>
            {label}
          </p>
          {description && <p className='text-xs text-muted-foreground'>{description}</p>}
        </div>
        <div className='flex shrink-0 items-center gap-2'>
          <Button
            type='button'
            variant='outline'
            size='icon'
            className='size-8'
            aria-label={`${label}を減らす`}
            disabled={value <= min}
            onClick={() => set(value - step)}
          >
            <Minus className='size-4' />
          </Button>
          <Input
            type='number'
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => set(parseFloat(e.target.value))}
            aria-label={label}
            className={NUMBER_INPUT}
          />
          <Button
            type='button'
            variant='outline'
            size='icon'
            className='size-8'
            aria-label={`${label}を増やす`}
            disabled={value >= max}
            onClick={() => set(value + step)}
          >
            <Plus className='size-4' />
          </Button>
          {/* 単位が無い行でも、ボタンの列を上下の行とそろえる */}
          <span className='w-4 text-sm text-muted-foreground'>{unit}</span>
        </div>
      </div>
      <Slider
        className={TRACK_OUTLINE}
        min={min}
        max={max}
        step={step}
        value={[value]}
        onValueChange={([v]) => set(v)}
      />
    </div>
  );
}
