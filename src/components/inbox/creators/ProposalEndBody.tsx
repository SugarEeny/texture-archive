import { memo } from 'react';
import type { PaymentProposal } from '../../../../server/helpers/inbox/payments/planPaymentProposals';

type End = Extract<PaymentProposal, { kind: 'end' }>;

interface Props {
  proposal: End;
}

/**
 * 終了日を入れるカードの中身。終了日は**読むだけ**（算出した値。人が直す欄は無い。計画 D10）。
 * 「継続のままにする」「終了日を入れる」のボタンはカードの下段（`ProposalCard`）が持つ。
 */
export const ProposalEndBody = memo(function ProposalEndBody({ proposal }: Props) {
  return (
    <div className='flex flex-col gap-3'>
      <p className='text-xs text-muted-foreground'>
        決済が止まっている。取り込み済みの契約へ終了日を入れて閉じる。
      </p>
      <div className='grid grid-cols-2 gap-3'>
        <div className='flex min-w-0 flex-col gap-1'>
          <span className='text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'>
            終了日
          </span>
          <div className='flex h-9 items-center rounded-lg border border-border bg-background px-3 text-sm tabular-nums'>
            {proposal.endedAt}
          </div>
        </div>
        <div className='flex min-w-0 flex-col gap-1'>
          <span aria-hidden className='text-[11px]'>
            &nbsp;
          </span>
          <p className='flex h-9 items-center text-xs text-muted-foreground'>
            最後の決済の 1 か月後
          </p>
        </div>
      </div>
    </div>
  );
});
