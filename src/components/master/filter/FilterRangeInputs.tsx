import type { ChangeEvent } from 'react';
import { Input } from '@/components/ui/input';

interface FilterRangeInputsProps {
  label: string;
  /** 入力欄の前置（`¥` 等） */
  unit: string;
  min: number | null;
  max: number | null;
  onChange: (min: number | null, max: number | null) => void;
}

/** 空欄・数値として読めない入力は null 扱い */
function parseValue(raw: string): number | null {
  if (raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/** 下限〜上限の数値入力2つ（金額・件数などの範囲絞り込み） */
export function FilterRangeInputs({ label, unit, min, max, onChange }: FilterRangeInputsProps) {
  const handleMinChange = (e: ChangeEvent<HTMLInputElement>) =>
    onChange(parseValue(e.target.value), max);
  const handleMaxChange = (e: ChangeEvent<HTMLInputElement>) =>
    onChange(min, parseValue(e.target.value));

  return (
    <div>
      <p className='mb-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground'>
        {label}
      </p>
      <div className='flex items-center gap-2'>
        <RangeField label={`${label}の下限`} unit={unit} value={min} onChange={handleMinChange} />
        <span className='text-sm text-muted-foreground'>〜</span>
        <RangeField label={`${label}の上限`} unit={unit} value={max} onChange={handleMaxChange} />
      </div>
    </div>
  );
}

function RangeField({
  label,
  unit,
  value,
  onChange
}: {
  label: string;
  unit: string;
  value: number | null;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
}) {
  // 枠は Input 自身に持たせ、単位は絶対配置の前置きにする（MasterTableLayout の検索欄と同じ作り）。
  // 外側の箱に枠を持たせると、全体共通のフォーカス枠（index.css の [data-slot]:focus-visible）が
  // 内側の小さな Input に出て、箱の中に二重の枠が見える
  return (
    <div className='relative flex flex-1 items-center'>
      <span className='pointer-events-none absolute left-3 text-xs text-muted-foreground'>
        {unit}
      </span>
      <Input
        type='text'
        inputMode='numeric'
        value={value ?? ''}
        onChange={onChange}
        aria-label={label}
        className='h-9 border-border bg-card pl-7 text-sm'
      />
    </div>
  );
}
