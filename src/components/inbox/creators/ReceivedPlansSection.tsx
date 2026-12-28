import { ChevronDown, ChevronRight } from 'lucide-react';
import { useReceivedPlansOpen } from '../../../hooks/inbox/payments/useReceivedPlansOpen';
import { summarizeReceivedPlans } from '../../../utils/payments/receivedPlans';
import { ReceivedPlanRow } from './ReceivedPlanRow';
import type { CollectedPlanDto } from '../../../../server/helpers/inbox/payments/paymentDtoTypes';

/**
 * 支払先の詳細に出す、畳める「届いたプラン」欄（拡張から届いたサイトのプラン）。
 * 0 件なら欄ごと出さない。畳んでも見出しに件数と内訳を残す。開閉は端末ごとに 1 値で覚える。
 */
const DEFAULT_HINT = '未登録のプランは、案のカードで選んで確定するとマスタに登録される。';

export function ReceivedPlansSection({
  plans,
  hint = DEFAULT_HINT
}: {
  plans: readonly CollectedPlanDto[];
  /** 未登録があるときの補足の一文。null で出さない */
  hint?: string | null;
}) {
  const { open, toggle } = useReceivedPlansOpen();
  if (plans.length === 0) return null;

  const summary = summarizeReceivedPlans(plans);
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <section className='@container flex flex-col gap-2'>
      <button
        type='button'
        aria-expanded={open}
        onClick={toggle}
        className='flex min-h-10 w-full items-center gap-2 rounded-lg px-2 text-left hover:bg-accent'
      >
        <Chevron size={16} aria-hidden='true' className='shrink-0' />
        <b className='text-sm font-semibold'>届いたプラン</b>
        <span className='inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-muted px-1.5 text-[11px] font-medium tabular-nums text-muted-foreground'>
          {summary.count}
        </span>
        <span className='ml-auto min-w-0 truncate text-xs font-medium text-muted-foreground'>
          {summary.text}
        </span>
      </button>
      {open && (
        <>
          <ul className='overflow-hidden rounded-xl border border-border bg-card'>
            {plans.map((p) => (
              <ReceivedPlanRow key={p.id} plan={p} />
            ))}
          </ul>
          {summary.unregistered > 0 && hint !== null && (
            <p className='text-xs text-muted-foreground'>{hint}</p>
          )}
        </>
      )}
    </section>
  );
}
