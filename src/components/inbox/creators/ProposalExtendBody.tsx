import { memo } from 'react';
import { formatPriceWithCurrency } from '../../../utils/formatPrice';
import { findOverlappingContract } from '../../../utils/payments/contractOverlap';
import type { PaymentContractDto } from '../../../../server/helpers/inbox/payments/paymentDtoTypes';
import type { PaymentProposal } from '../../../../server/helpers/inbox/payments/planPaymentProposals';

type Extend = Extract<PaymentProposal, { kind: 'extend' }>;

interface Props {
  proposal: Extend;
  /** この支払先の決済が結ばれている契約（表示名付き） */
  contracts: readonly PaymentContractDto[];
}

const money = (amount: number, currency: string) =>
  formatPriceWithCurrency(amount, currency) ?? `${currency} ${amount}`;

/** `山田太郎 / スタンダード ¥500 ・ 2025-01-15 〜 継続中` */
function describeContract(c: PaymentContractDto): string {
  return `${c.label} ${money(c.amount, c.currency)} ・ ${c.startedAt} 〜 ${c.endedAt ?? '継続中'}`;
}

/**
 * 既存の契約に追加するカードの中身。**追加先の契約は読むだけ**（サーバーが決めた契約と一致しないと
 * 確定が 409 になるので、選び直す手段は置かない。計画 D4）。別プランの契約と期間が重なるときは、
 * 操作の無い注記だけを出す（重なりは画面で計算した参考情報。本当の判定は確定時の 409）。
 */
export const ProposalExtendBody = memo(function ProposalExtendBody({ proposal, contracts }: Props) {
  const target = contracts.find((c) => c.id === proposal.contractId);
  const overlap = target ? findOverlappingContract(target, contracts) : null;
  return (
    <div className='flex flex-col gap-3'>
      <div className='flex min-w-0 flex-col gap-1'>
        <span className='text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'>
          追加先の契約
        </span>
        <div className='flex h-9 min-w-0 items-center rounded-lg border border-border bg-background px-3 text-sm'>
          <span className='truncate'>
            {target ? describeContract(target) : '(契約が見つかりません)'}
          </span>
        </div>
      </div>
      {overlap && (
        <p
          data-testid='extend-overlap-note'
          className='rounded-lg border border-warning px-3 py-2 text-xs font-semibold text-warning'
        >
          {`別の契約「${describeContract(overlap)}」と期間が重なる`}
        </p>
      )}
    </div>
  );
});
