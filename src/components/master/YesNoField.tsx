import { Label } from '@/components/ui/label';
import { FilterSegment } from './filter/FilterSegment';

interface Props {
  label: string;
  /** 「あり」にすると何が起きるか（1 行） */
  note: string;
  value: boolean;
  onChange: (value: boolean) => void;
}

const OPTIONS = [
  { value: 'no', label: 'なし' },
  { value: 'yes', label: 'あり' }
] as const;

/** マスタの編集ダイアログの「なし / あり」の欄（2 択のセグメント + 説明） */
export function YesNoField({ label, note, value, onChange }: Props) {
  return (
    <div>
      <Label className='mb-1 block'>{label}</Label>
      <FilterSegment
        fill
        label={label}
        options={OPTIONS}
        value={value ? 'yes' : 'no'}
        onChange={(v) => v !== null && onChange(v === 'yes')}
      />
      <p className='mt-1 text-xs text-muted-foreground'>{note}</p>
    </div>
  );
}
