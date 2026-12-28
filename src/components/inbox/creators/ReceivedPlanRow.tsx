import { memo } from 'react';
import { cn } from '../../../lib/utils';
import { formatAmount } from '../../../utils/fileMetadata/readyCardParts';
import {
  RECEIVED_PLAN_STATUS_LABEL,
  receivedPlanStatus,
  type ReceivedPlanStatus
} from '../../../utils/payments/receivedPlans';
import { AdultTag } from '../../common/AdultTag';
import { PlanThumb } from './PlanThumb';
import type { CollectedPlanDto } from '../../../../server/helpers/inbox/payments/paymentDtoTypes';

const TAG = 'inline-flex h-5.5 shrink-0 items-center rounded-full px-2 text-[11px] font-medium';
const STATUS_CLASS: Record<ReceivedPlanStatus, string> = {
  unregistered: 'border border-warning text-warning',
  registered: 'bg-success-soft text-success',
  gone: 'bg-muted text-muted-foreground'
};

function StatusTag({ status }: { status: ReceivedPlanStatus }) {
  return (
    <span className={cn(TAG, STATUS_CLASS[status])}>{RECEIVED_PLAN_STATUS_LABEL[status]}</span>
  );
}

/**
 * 届いたプランの 1 行。高さは説明の有無に関係なく固定（PC 56px・SP 76px）。
 * PC（コンテナ幅 512px 以上）= 3 列、SP = 3 段。どちらかだけが表示される。
 */
export const ReceivedPlanRow = memo(function ReceivedPlanRow({ plan }: { plan: CollectedPlanDto }) {
  const status = receivedPlanStatus(plan);
  const gone = status === 'gone';
  const amount = `月額 ${formatAmount({ price: plan.fee, currency: plan.currency })}`;
  const nameClass = cn(
    'truncate text-sm',
    gone ? 'font-medium text-muted-foreground' : 'font-semibold'
  );
  const amountClass = cn(
    'whitespace-nowrap tabular-nums',
    gone ? 'font-medium text-muted-foreground' : 'font-semibold'
  );
  const description = plan.description ? (
    <p className='truncate text-xs font-medium text-muted-foreground'>{plan.description}</p>
  ) : null;

  return (
    <li className='border-t border-border first:border-t-0'>
      <div className='hidden h-14 grid-cols-[64px_minmax(0,1fr)_128px] items-center gap-3 px-4 @lg:grid'>
        <PlanThumb src={plan.imageUrl} />
        <div className='min-w-0'>
          <div className='flex min-w-0 items-center gap-2'>
            <span className={nameClass}>{plan.name}</span>
            {plan.supporting && <SupportingTag />}
            {plan.adult && <AdultTag />}
          </div>
          {description}
        </div>
        <div className='flex flex-col items-end gap-1'>
          <span className={amountClass}>{amount}</span>
          <StatusTag status={status} />
        </div>
      </div>
      <div className='flex h-19 items-center gap-3 px-3 @lg:hidden'>
        <PlanThumb src={plan.imageUrl} />
        <div className='flex min-w-0 flex-1 flex-col justify-center'>
          <div className='flex min-w-0 items-center justify-between gap-2'>
            <span className={cn(nameClass, 'flex-1')}>{plan.name}</span>
            <StatusTag status={status} />
          </div>
          <p className='truncate text-xs font-medium tabular-nums text-muted-foreground'>
            {amount}
            {plan.supporting && ' ・ いま支援中'}
            {plan.adult && (
              <>
                {' ・ '}
                <span className='font-semibold text-destructive'>R18</span>
              </>
            )}
          </p>
          {description}
        </div>
      </div>
    </li>
  );
});

function SupportingTag() {
  return (
    <span className={cn(TAG, 'gap-1 font-semibold text-foreground')}>
      <span aria-hidden className='size-1.5 rounded-full bg-foreground' />
      いま支援中
    </span>
  );
}
