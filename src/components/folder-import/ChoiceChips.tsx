import { useId } from 'react';
import { cn } from '@/lib/utils';
import { Eyebrow } from './Eyebrow';

interface Props<T extends string> {
  label: string;
  value: T | null;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}

/** 見出しつきの、横に並べて折り返す単一選択（作品形式・入手経路・レーティング・持ち主） */
export function ChoiceChips<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled
}: Props<T>) {
  const labelId = useId();
  return (
    <div className='flex flex-col gap-2'>
      <Eyebrow id={labelId}>{label}</Eyebrow>
      <div role='radiogroup' aria-labelledby={labelId} className='flex flex-wrap gap-1'>
        {options.map((option) => {
          const isActive = option.value === value;
          return (
            <button
              key={option.value}
              type='button'
              role='radio'
              aria-checked={isActive}
              disabled={disabled}
              onClick={() => onChange(option.value)}
              className={cn(
                'h-9 rounded-lg border border-border px-3 text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-45 max-lg:h-10',
                isActive ? 'bg-primary-soft text-primary' : 'hover:bg-accent'
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
