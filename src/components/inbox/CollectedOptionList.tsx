import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface CollectedOption<T extends string> {
  value: T;
  label: string;
  /** あれば右端に件数バッジ。無ければ選択中だけチェックを出す */
  count?: number;
}

interface Props<T extends string> {
  value: T;
  options: readonly CollectedOption<T>[];
  onChange: (value: T) => void;
  'aria-label': string;
}

/**
 * 縦並びの radio 行（絞り込みドロワーの状態・並び順）。選択中は bg-primary-soft + text-primary。
 * 矢印キー移動は足さない（旧 CollectedStatusTabs と同水準）
 */
export function CollectedOptionList<T extends string>({
  value,
  options,
  onChange,
  'aria-label': ariaLabel
}: Props<T>) {
  return (
    <div role='radiogroup' aria-label={ariaLabel} className='flex flex-col gap-0.5'>
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type='button'
            role='radio'
            aria-checked={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              'flex h-10 items-center justify-between gap-2 rounded-lg px-3 text-sm font-medium',
              active ? 'bg-primary-soft text-primary' : 'hover:bg-accent'
            )}
          >
            {opt.label}
            {opt.count !== undefined ? (
              <span className='inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-muted px-1.5 text-[11px] font-medium tabular-nums text-muted-foreground'>
                {opt.count}
              </span>
            ) : active ? (
              <Check aria-hidden className='size-4' />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
