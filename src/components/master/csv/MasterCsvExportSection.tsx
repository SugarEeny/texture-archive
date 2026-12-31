import { useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import type { UseMasterCsvReturn } from '@/hooks/useMasterCsv';
import type { MasterCsvExportProfile } from '@/types/masterCsv';

/** 一覧を絞り込んでいるときの対象。絞っていなければ渡さない */
export interface MasterCsvSelection {
  /** 一覧に出ている行の ID */
  ids: readonly number[];
  /** 絞り込む前の件数 */
  total: number;
}

interface Props extends Pick<
  UseMasterCsvReturn,
  'exportProfile' | 'setExportProfile' | 'download' | 'downloading'
> {
  /** 種目名（タグ / タグカテゴリー） */
  label: string;
  selection?: MasterCsvSelection;
}

interface RadioOption<T extends string> {
  value: T;
  label: string;
}

const PROFILE_OPTIONS: readonly RadioOption<MasterCsvExportProfile>[] = [
  { value: 'excel', label: 'Excel 用（BOM あり・CRLF）' },
  { value: 'plain', label: 'その他ツール用（BOM なし・LF）' }
];

function RadioRows<T extends string>({
  name,
  label,
  options,
  value,
  onChange
}: {
  name: string;
  label: string;
  options: readonly RadioOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <RadioGroup
      aria-label={label}
      value={value}
      onValueChange={(v) => onChange(v as T)}
      className='gap-2'
    >
      {options.map((option) => (
        <div key={option.value} className='flex items-center gap-2'>
          <RadioGroupItem value={option.value} id={`${name}-${option.value}`} />
          <Label htmlFor={`${name}-${option.value}`} className='text-sm font-normal'>
            {option.label}
          </Label>
        </div>
      ))}
    </RadioGroup>
  );
}

/** CSV ダイアログの「書き出す」。一覧を絞り込んでいるときだけ、その行だけを出すか選べる */
export function MasterCsvExportSection({
  label,
  selection,
  exportProfile,
  setExportProfile,
  download,
  downloading
}: Props) {
  const [scope, setScope] = useState<'filtered' | 'all'>('filtered');
  // 絞り込んでいなければ選択肢ごと出さないので、選んだ値に関わらず全件になる
  const ids = selection && scope === 'filtered' ? selection.ids : undefined;

  return (
    <section className='flex flex-col gap-3 rounded-xl border border-border bg-card p-4'>
      <h3 className='text-sm font-medium'>書き出す</h3>
      {selection && (
        <div className='border-b border-border pb-3'>
          <RadioRows
            name='csv-scope'
            label='書き出す範囲'
            options={[
              { value: 'filtered', label: `絞り込み中の${label}（${selection.ids.length}件）` },
              { value: 'all', label: `すべての${label}（${selection.total}件）` }
            ]}
            value={scope}
            onChange={setScope}
          />
        </div>
      )}
      <RadioRows
        name='csv-profile'
        label='用途'
        options={PROFILE_OPTIONS}
        value={exportProfile}
        onChange={setExportProfile}
      />
      <Button
        variant='outline'
        size='sm'
        className='self-start has-[>[data-slot=brand-spinner]]:px-2.5'
        onClick={() => download(ids)}
        disabled={downloading || ids?.length === 0}
      >
        {downloading ? <BrandSpinner size={16} /> : <Download size={14} />}
        {ids ? `絞り込み中の ${ids.length}件を書き出す` : `全${label}を書き出す`}
      </Button>
    </section>
  );
}
