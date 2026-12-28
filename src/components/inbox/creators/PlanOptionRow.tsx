import { memo } from 'react';
import { Check } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { formatAmount } from '../../../utils/fileMetadata/readyCardParts';
import type { PlanOption } from '../../../utils/payments/planOptions';

const TAG = 'shrink-0 rounded-full px-2 text-[11px] leading-[22px]';

interface Props {
  option: PlanOption;
  current: boolean;
  onSelect: (option: PlanOption) => void;
}

/** 「500 JPY」。マスタの一覧の行・届いたプランの欄と同じ書式 */
function feeLabel(fee: NonNullable<PlanOption['fee']>): string {
  return formatAmount({ price: fee.amount, currency: fee.currency });
}

/**
 * プランの選択肢の 1 行（承認済みデザイン）。PC は 1 行（名前 ・ 月額 ・ タグ ・ チェック）、
 * SP は最小 48px の 2 行（名前の下に「月額 …」）。切り替えは CSS（`sm:`）だけで行う。
 */
export const PlanOptionRow = memo(function PlanOptionRow({ option, current, onSelect }: Props) {
  return (
    <button
      type='button'
      role='option'
      aria-selected={current}
      onClick={() => onSelect(option)}
      className={cn(
        'flex min-h-12 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-accent sm:min-h-9',
        current && 'text-primary',
        option.muted && 'text-muted-foreground'
      )}
    >
      <span className='min-w-0 flex-1'>
        <span className={cn('block truncate', current && 'font-semibold')}>{option.name}</span>
        {option.fee && (
          <span className='block text-xs font-medium tabular-nums text-muted-foreground sm:hidden'>
            月額 {feeLabel(option.fee)}
          </span>
        )}
      </span>
      {option.fee && (
        <span className='hidden shrink-0 text-xs font-medium tabular-nums text-muted-foreground sm:inline'>
          {feeLabel(option.fee)}
        </span>
      )}
      {option.tag && <span className={cn(TAG, 'bg-success-soft text-success')}>{option.tag}</span>}
      {option.muted && <span className={cn(TAG, 'bg-muted text-muted-foreground')}>廃止</span>}
      {current && <Check className='size-4 shrink-0' aria-hidden />}
    </button>
  );
});
