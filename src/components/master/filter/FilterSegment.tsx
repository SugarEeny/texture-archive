import { cn } from '@/lib/utils';

export interface FilterSegmentOption {
  /** null は「すべて」（未指定に戻す） */
  value: string | null;
  label: string;
  /** 選択中の色味。未指定は primary-soft、'destructive' は除外系の赤 */
  tone?: 'destructive';
}

interface FilterSegmentProps {
  /** グループ名。radiogroup の aria-label に使う（見出しは呼び出し側が別途描く） */
  label: string;
  options: readonly FilterSegmentOption[];
  value: string | null;
  onChange: (value: string | null) => void;
  /** 高さ 36px・全幅で各項目を等分する（ダイアログの入力欄用） */
  fill?: boolean;
  /** 'sm' は高さ 28px・text-xs（タグ欄の OR/AND など小さな切替用） */
  size?: 'sm';
}

/**
 * 「すべて / あり / なし」のような排他選択のセグメント。
 * Portal を使う shadcn Select/RadioGroup の見た目に依存せず、自前の role='radiogroup' で組む
 * （ドロワーの外側クリック判定を邪魔しないため。frontend-conventions.md）。
 */
export function FilterSegment({ label, options, value, onChange, fill, size }: FilterSegmentProps) {
  return (
    <div
      role='radiogroup'
      aria-label={label}
      className={cn(
        'overflow-hidden rounded-lg border border-border',
        fill ? 'flex h-9 w-full' : size === 'sm' ? 'inline-flex h-7' : 'inline-flex h-8'
      )}
    >
      {options.map((option, index) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value ?? '__all__'}
            type='button'
            role='radio'
            aria-checked={checked}
            onClick={() => onChange(option.value)}
            className={cn(
              'transition-colors',
              size === 'sm' ? 'px-3 text-xs' : fill ? 'px-1 text-sm' : 'px-3.5 text-sm',
              fill && 'flex-1',
              // 幅は等分なので、4 択以上は狭い画面で文字が折り返して欠けないよう小さくする
              fill && options.length > 3 && 'max-sm:px-0 max-sm:text-xs',
              index > 0 && 'border-l border-border',
              checked
                ? option.tone === 'destructive'
                  ? 'bg-destructive/10 font-semibold text-destructive'
                  : 'bg-primary-soft font-semibold text-primary'
                : 'text-muted-foreground hover:bg-accent'
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
