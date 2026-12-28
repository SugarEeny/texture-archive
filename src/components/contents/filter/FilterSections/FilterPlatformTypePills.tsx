import { PillButton } from './PillButton';
import type { FilterState } from '../../../../types/ui';

/** 「購入 / サブスク」の種別ピル。プラットフォーム項目の見出し行の右に置く。 */
export function FilterPlatformTypePills({
  selected,
  onToggle
}: {
  selected: FilterState['platformTypes'];
  onToggle: (type: 'purchase' | 'subscription') => void;
}) {
  return (
    <div className='flex gap-1'>
      {(['purchase', 'subscription'] as const).map((type) => (
        <PillButton
          key={type}
          size='sm'
          selected={selected.includes(type)}
          onClick={() => onToggle(type)}
        >
          {type === 'purchase' ? '購入' : 'サブスク'}
        </PillButton>
      ))}
    </div>
  );
}
