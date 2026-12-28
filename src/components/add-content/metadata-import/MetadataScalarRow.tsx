import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { ArrowRight } from 'lucide-react';
import { cn } from '../../../lib/utils';

interface Props {
  id: string;
  label: string;
  /** 取り込む値 */
  value: string;
  /** 現在フォームに入っている値。異なるときだけ「現在値 → 新値」を見せる */
  currentValue?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** タイトル行の別候補ラジオなど、行に添える追加 UI */
  children?: React.ReactNode;
  /** 値の見た目を変えたい行（説明文の 3 行畳み等） */
  valueClassName?: string;
  /** 行の下に添える注記（持ち主の入れ替え）。警告色 */
  note?: string;
}

export function MetadataScalarRow({
  id,
  label,
  value,
  currentValue,
  checked,
  onCheckedChange,
  children,
  valueClassName,
  note
}: Props) {
  const replaces = Boolean(currentValue?.trim()) && currentValue?.trim() !== value;

  return (
    <div className='flex items-start gap-2.5 py-1.5'>
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(next) => onCheckedChange(next === true)}
        // ラベル要素には値も併記するため、チェックボックス自身は項目名だけを名乗る
        aria-label={label}
        className='mt-0.5 shrink-0'
      />
      <div className='min-w-0 flex-1 space-y-1'>
        <Label htmlFor={id} className='flex flex-wrap items-baseline gap-x-2 gap-y-0.5'>
          {/* 「サークル / 作者」まで2行に収まる幅。break-keep で語の途中では折らない */}
          <span className='text-xs text-muted-foreground w-24 shrink-0 break-keep'>{label}</span>
          {replaces && (
            <span className='inline-flex items-center gap-1 text-xs text-muted-foreground'>
              <span className='line-through'>{currentValue}</span>
              <ArrowRight className='size-3' />
            </span>
          )}
          <span className={cn('text-sm font-medium break-all', valueClassName)}>{value}</span>
        </Label>
        {note && <p className='text-[11px] font-medium text-warning'>{note}</p>}
        {children}
      </div>
    </div>
  );
}
