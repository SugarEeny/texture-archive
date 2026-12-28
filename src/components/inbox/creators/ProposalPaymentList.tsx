import { memo, useMemo, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '../../../lib/utils';
import { formatPriceWithCurrency } from '../../../utils/formatPrice';
import type { PaymentDto } from '../../../../server/helpers/inbox/payments/paymentDtoTypes';

export type ProposalPaymentRow = Pick<
  PaymentDto,
  'id' | 'paidDay' | 'paymentId' | 'amount' | 'currency' | 'contractId'
>;

interface Props {
  /** 案に含まれる決済 */
  payments: readonly ProposalPaymentRow[];
  /** 契約 id → 表示名。渡すと、契約に結ばれている決済の行にその契約名を出す（要確認のカード用） */
  contractLabels?: ReadonlyMap<number, string>;
  /** 開閉ボタンの右に置く操作（「取り込まない」「確定」など） */
  actions?: ReactNode;
}

/** 開いたときに最初に見せる件数。残りは「… 残り N 件」で全部開く */
const PREVIEW_COUNT = 3;

const money = (amount: number, currency: string) =>
  formatPriceWithCurrency(amount, currency) ?? `${currency} ${amount}`;

/**
 * 案のカードの「決済 N 件を見る / 閉じる」と、決済の行（`日付 / 決済 ID / 金額`）。
 * 新しい日付が上。多いときは先頭 3 件だけ出し、「… 残り N 件」を押すと全部開く。
 * 開閉・展開は内側の状態（props だけで描く部品）。
 */
export const ProposalPaymentList = memo(function ProposalPaymentList({
  payments,
  contractLabels,
  actions
}: Props) {
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const sorted = useMemo(
    () =>
      [...payments].sort((a, b) =>
        a.paidDay === b.paidDay ? b.id - a.id : a.paidDay < b.paidDay ? 1 : -1
      ),
    [payments]
  );
  const visible = showAll ? sorted : sorted.slice(0, PREVIEW_COUNT);
  const rest = sorted.length - visible.length;

  return (
    <div>
      <div className='flex flex-wrap items-center gap-2'>
        <Button
          type='button'
          variant='link'
          size='sm'
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className='px-0 text-primary'
        >
          {`決済 ${payments.length} 件を${open ? '閉じる' : '見る'}`}
          <ChevronDown className={cn('size-4', open && 'rotate-180')} aria-hidden />
        </Button>
        {actions && <div className='ml-auto flex items-center gap-2'>{actions}</div>}
      </div>
      {open && (
        <div className='mt-1 text-xs tabular-nums'>
          <ul>
            {visible.map((p, i) => {
              const label = p.contractId === null ? undefined : contractLabels?.get(p.contractId);
              return (
                <li
                  key={p.id}
                  className={cn(
                    'grid h-8 grid-cols-[110px_1fr_auto] items-center gap-3 border-border',
                    i > 0 && 'border-t'
                  )}
                >
                  <span>{p.paidDay}</span>
                  <span className='flex min-w-0 items-center gap-2 text-muted-foreground'>
                    <span className='truncate'>{p.paymentId}</span>
                    {label && <span className='truncate text-foreground'>{label}</span>}
                  </span>
                  <span>{money(p.amount, p.currency)}</span>
                </li>
              );
            })}
          </ul>
          {rest > 0 && (
            <div className='flex h-8 items-center border-t border-border'>
              <button
                type='button'
                onClick={() => setShowAll(true)}
                className='text-muted-foreground hover:text-foreground'
              >
                {`… 残り ${rest} 件`}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
});
