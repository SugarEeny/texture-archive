import { useMasterData } from '@/contexts/useMasterData';
import { ChoiceChips } from '../ChoiceChips';
import { WarningNote } from '../WarningNote';

const UNSET = '';

interface Props {
  value: string | null;
  onChange: (value: string | null) => void;
  disabled?: boolean;
}

/** 採録からレーティングが決まらない作品に入れる値。未設定の間だけ、見え方の注意を出す */
export function ImportRatingField({ value, onChange, disabled }: Props) {
  const { maturityRatings } = useMasterData();
  return (
    <div className='flex flex-col gap-2'>
      <ChoiceChips
        label='レーティングが決まらない作品'
        value={value ?? UNSET}
        options={[
          { value: UNSET, label: '未設定' },
          ...maturityRatings.map(({ id, name }) => ({ value: id, label: name }))
        ]}
        onChange={(next) => onChange(next === UNSET ? null : next)}
        disabled={disabled}
      />
      {value === null ? (
        <WarningNote>
          未設定のままだと、視聴制限のあるユーザーにも表示されることがあります
        </WarningNote>
      ) : (
        <p className='text-xs font-medium text-muted-foreground'>
          レーティングが分からない作品は、すべて選んだ値で登録します
        </p>
      )}
    </div>
  );
}
