import { Calendar, Clock } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/**
 * ブラウザ標準の日付 / 時刻の入力に、iOS Safari 向けの補正を重ねたもの。
 *
 * iOS Safari の input[type=date|time|datetime-local] は空だと何も描かず、高さも幅も他の欄とそろわない。
 * 空のときの文字と飾りのアイコンをここで重ね、見せるかどうかと見た目の補正は
 * `src/index.css` の `ta-native-picker` ブロック（iOS のタッチ端末だけに効く）が決める。
 * PC の Chrome などは標準で「年/月/日」とアイコンを出すので、重ねたものは隠れたまま二重にならない。
 * 承認済みデザイン案 B（「追加ページ スマホ案」）。
 */
interface Props extends Omit<React.ComponentProps<'input'>, 'type' | 'value' | 'onChange'> {
  kind: 'date' | 'time' | 'datetime-local';
  value: string;
  onChange: (value: string) => void;
  /** 空のときに重ねる文字（「年/月/日」「--:--」「年/月/日 --:--」など） */
  placeholder: string;
}

export function NativePickerInput({
  kind,
  value,
  onChange,
  placeholder,
  className,
  ...rest
}: Props) {
  const Icon = kind === 'time' ? Clock : Calendar;
  return (
    <div className='relative min-w-0'>
      <Input
        {...rest}
        type={kind}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn('ta-native-picker min-w-0', className)}
      />
      {value === '' && (
        <span
          aria-hidden='true'
          className='ta-native-picker-placeholder pointer-events-none absolute inset-y-0 left-3 hidden items-center text-base text-muted-foreground md:text-sm'
        >
          {placeholder}
        </span>
      )}
      <span
        aria-hidden='true'
        className='ta-native-picker-icon pointer-events-none absolute inset-y-0 right-3 hidden items-center text-muted-foreground'
      >
        <Icon className='size-4' />
      </span>
    </div>
  );
}
