import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface Choice<T extends string> {
  value: T;
  label: string;
}

interface Props<T extends string> {
  /** 何についての選択かを表す見出し。読み上げと自動テストの識別子を兼ねる */
  label: string;
  value: T;
  choices: readonly Choice<T>[];
  disabled?: boolean;
  onChange: (value: T) => void;
}

/**
 * 2〜3 択のピル。**アクセシブル名に見出しを含める**（`進捗 移す` のように）。
 * 同じ画面に「移す / 捨てる」の組が複数出るので、ラベルだけでは指し示せない。
 */
export function DuplicateChoiceGroup<T extends string>({
  label,
  value,
  choices,
  disabled = false,
  onChange
}: Props<T>) {
  return (
    <div role='group' aria-label={label} className='flex flex-wrap items-center gap-2'>
      {choices.map((c) => (
        <Button
          key={c.value}
          type='button'
          size='sm'
          variant='outline'
          aria-pressed={c.value === value}
          aria-label={`${label} ${c.label}`}
          disabled={disabled}
          onClick={() => onChange(c.value)}
          className={cn(
            c.value === value &&
              'bg-primary-soft text-primary hover:bg-primary-soft hover:text-primary'
          )}
        >
          {c.label}
        </Button>
      ))}
    </div>
  );
}
