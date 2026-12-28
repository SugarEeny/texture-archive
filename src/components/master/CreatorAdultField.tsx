import { Label } from '@/components/ui/label';
import { FilterSegment } from './filter/FilterSegment';
import type { AdultChoiceApi, AdultChoiceValue } from '@/hooks/useAdultChoice';

interface Props {
  state: Pick<AdultChoiceApi, 'value' | 'setValue'>;
}

const OPTIONS = [
  { value: 'unset', label: '未設定' },
  { value: 'no', label: 'なし' },
  { value: 'yes', label: 'あり' }
] as const;

/** クリエイター編集ダイアログの「成人向け」欄（3 択のセグメント + 説明 1 行） */
export function CreatorAdultField({ state }: Props) {
  return (
    <div>
      <Label className='mb-1 block'>成人向け</Label>
      <FilterSegment
        fill
        label='成人向け'
        options={OPTIONS}
        value={state.value}
        onChange={(v) => v !== null && state.setValue(v as AdultChoiceValue)}
      />
      <p className='mt-1 text-xs text-muted-foreground'>
        未設定のときだけ、取り込みで届いた値が入ります。「なし」にすると上書きされません。
      </p>
    </div>
  );
}
