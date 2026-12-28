import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export interface RangeFieldSpec {
  value: string;
  onChange: (value: string) => void;
  'aria-label': string;
  id?: string;
  placeholder?: string;
}

/** 「入力 〜 入力」の範囲入力（日付・価格で共通）。地は沈んだ面（bg-background）、高さ 36px */
export function FilterRangeFields({
  type,
  from,
  to,
  prefix,
  min
}: {
  type: 'date' | 'number';
  from: RangeFieldSpec;
  to: RangeFieldSpec;
  /** 入力欄の前置き（価格の「¥」など） */
  prefix?: string;
  min?: number;
}) {
  return (
    <div className='flex items-center gap-2'>
      <RangeInput type={type} spec={from} prefix={prefix} min={min} />
      <span className='shrink-0 text-xs text-muted-foreground'>〜</span>
      <RangeInput type={type} spec={to} prefix={prefix} min={min} />
    </div>
  );
}

function RangeInput({
  type,
  spec,
  prefix,
  min
}: {
  type: 'date' | 'number';
  spec: RangeFieldSpec;
  prefix?: string;
  min?: number;
}) {
  // 前置きは絶対配置（master の FilterRangeInputs と同じ作り。枠は Input 自身に持たせる）
  return (
    <div className='relative flex flex-1 items-center'>
      {prefix && (
        <span className='pointer-events-none absolute left-3 text-xs text-muted-foreground'>
          {prefix}
        </span>
      )}
      <Input
        type={type}
        id={spec.id}
        aria-label={spec['aria-label']}
        min={min}
        value={spec.value}
        placeholder={spec.placeholder}
        onChange={(e) => spec.onChange(e.target.value)}
        className={cn(
          'h-9 border-border bg-background text-sm dark:bg-background',
          prefix && 'pl-7'
        )}
      />
    </div>
  );
}
