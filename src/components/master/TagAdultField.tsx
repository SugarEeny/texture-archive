import { Label } from '@/components/ui/label';
import { FilterSegment } from './filter/FilterSegment';

interface Props {
  value: boolean;
  onChange: (value: boolean) => void;
}

const OPTIONS = [
  { value: 'no', label: 'なし' },
  { value: 'yes', label: 'あり' }
] as const;

/** タグ編集ダイアログの「成人向け」欄（2 択のセグメント + 説明 1 行） */
export function TagAdultField({ value, onChange }: Props) {
  return (
    <div>
      <Label className='mb-1 block'>成人向け</Label>
      <FilterSegment
        fill
        label='成人向け'
        options={OPTIONS}
        value={value ? 'yes' : 'no'}
        onChange={(v) => v !== null && onChange(v === 'yes')}
      />
      <p className='mt-1 text-xs text-muted-foreground'>
        あり にすると、R18 の作品を見られないユーザーにはこのタグが表示されません
      </p>
    </div>
  );
}
