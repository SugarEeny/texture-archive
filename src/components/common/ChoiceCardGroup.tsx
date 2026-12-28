import { useId } from 'react';
import { RadioGroup, RadioGroupItem } from '../ui/radio-group';
import { Label } from '../ui/label';
import { cn } from '@/lib/utils';

interface Option {
  value: string;
  label: string;
  description?: string;
}

interface Props {
  /** 見出し。省略すると描かない（呼び出し側が eyebrow 等で見出しを出すとき） */
  label?: string;
  value: string;
  onChange: (v: string) => void;
  options: Option[];
  description?: string;
  disabled?: boolean;
  disabledNote?: string;
  /** sm 以上の列数。省略時は選択肢が 2 つ以上なら 2 列（従来どおり） */
  columns?: 2 | 3;
}

// Tailwind の JIT はテンプレート文字列で組んだクラスを拾わないので静的な対応表にする
const COLUMNS_CLASS: Record<1 | 2 | 3, string> = {
  1: 'sm:grid-cols-1',
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-3'
};

/** 設定項目1つ分の Choice Card 行（モバイル1列 / sm 以上は 2 列か `columns` で指定）。設定画面とビューアで共用。 */
export function ChoiceCardGroup({
  label,
  value,
  onChange,
  options,
  description,
  disabled,
  disabledNote,
  columns
}: Props) {
  const groupId = useId();
  const resolvedColumns = columns ?? (options.length >= 2 ? 2 : 1);
  return (
    <div data-setting={label} className='space-y-2'>
      {label && (
        <p data-setting-label className='text-base font-medium'>
          {label}
        </p>
      )}
      <RadioGroup
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        className={cn(
          'grid grid-cols-1 gap-3',
          COLUMNS_CLASS[resolvedColumns],
          disabled && 'pointer-events-none opacity-50'
        )}
      >
        {options.map((o) => (
          <Label
            key={o.value}
            htmlFor={`${groupId}-${o.value}`}
            className='flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border p-4 font-normal transition-colors hover:bg-accent has-data-[state=checked]:bg-primary-soft has-data-[state=checked]:text-primary'
          >
            <span className='space-y-0.5'>
              <span className='block text-sm font-medium'>{o.label}</span>
              {o.description && (
                <span className='block text-xs text-muted-foreground'>{o.description}</span>
              )}
            </span>
            <RadioGroupItem id={`${groupId}-${o.value}`} value={o.value} className='shrink-0' />
          </Label>
        ))}
      </RadioGroup>
      {disabled && disabledNote ? (
        <p className='text-xs text-muted-foreground'>{disabledNote}</p>
      ) : (
        description && <p className='text-xs text-muted-foreground'>{description}</p>
      )}
    </div>
  );
}
