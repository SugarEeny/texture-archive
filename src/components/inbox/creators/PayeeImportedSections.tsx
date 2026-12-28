import { memo } from 'react';
import { Button } from '@/components/ui/button';
import { formatPriceWithCurrency } from '../../../utils/formatPrice';
import type {
  PaymentContractDto,
  PaymentDto
} from '../../../../server/helpers/inbox/payments/paymentDtoTypes';

interface Props {
  contracts: readonly PaymentContractDto[];
  payments: readonly PaymentDto[];
  /** 取り込みに戻す（取り込まない印を外す）。決済 id を渡す */
  onRestore: (paymentIds: number[]) => void;
  disabled?: boolean;
}

const money = (amount: number, currency: string) =>
  formatPriceWithCurrency(amount, currency) ?? `${currency} ${amount}`;

const HEADING = 'text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground';

/**
 * 「取り込み済みも表示」ON のときの右ペインの下段（ユーザー決定 D6。デザインには無い欄）。
 * - 取り込み済みの契約: この支払先の決済が結ばれた契約（表示名・額・期間・結ばれた決済の件数）
 * - 取り込まない決済: 「取り込まない」を押した決済。誤操作を戻す道がほかに無いので「取り込みに戻す」を置く
 * どちらも中身が無ければ欄ごと出さない。
 */
export const PayeeImportedSections = memo(function PayeeImportedSections({
  contracts,
  payments,
  onRestore,
  disabled = false
}: Props) {
  const skipped = payments.filter((p) => p.skipped);
  if (contracts.length === 0 && skipped.length === 0) return null;

  return (
    <div className='flex flex-col gap-4'>
      {contracts.length > 0 && (
        <section className='flex flex-col gap-2'>
          <h3 className={HEADING}>取り込み済みの契約</h3>
          <ul className='flex flex-col divide-y divide-border rounded-xl border border-border bg-card'>
            {contracts.map((c) => (
              <li key={c.id} className='flex flex-col gap-0.5 px-3 py-2'>
                <span className='text-sm font-medium'>
                  {c.label} {money(c.amount, c.currency)}
                </span>
                <span className='text-xs tabular-nums text-muted-foreground'>
                  {c.startedAt} 〜 {c.endedAt ?? '継続中'} ・ 決済{' '}
                  {payments.filter((p) => p.contractId === c.id).length} 件
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {skipped.length > 0 && (
        <section className='flex flex-col gap-2'>
          <h3 className={HEADING}>取り込まない決済</h3>
          <ul className='flex flex-col divide-y divide-border rounded-xl border border-border bg-card'>
            {skipped.map((p) => (
              <li key={p.id} className='flex items-center gap-3 px-3 py-2'>
                <span className='text-sm tabular-nums'>{p.paidDay}</span>
                <span className='min-w-0 flex-1 truncate text-xs text-muted-foreground'>
                  {p.paymentId}
                </span>
                <span className='text-sm tabular-nums'>{money(p.amount, p.currency)}</span>
                <Button
                  type='button'
                  variant='ghost'
                  size='sm'
                  disabled={disabled}
                  onClick={() => onRestore([p.id])}
                >
                  取り込みに戻す
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
});
