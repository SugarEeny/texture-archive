import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ProposalEndBody } from './ProposalEndBody';
import type { PaymentProposal } from '../../../../server/helpers/inbox/payments/planPaymentProposals';

type End = Extract<PaymentProposal, { kind: 'end' }>;

const proposal: End = {
  kind: 'end',
  contractId: 3,
  cycle: 'monthly',
  startedAt: '2024-02-10',
  endedAt: '2025-06-10',
  amount: 800,
  currency: 'JPY',
  paymentIds: [1, 2]
};

describe('ProposalEndBody', () => {
  it('説明・読むだけの終了日・「最後の決済の 1 か月後」を出す', () => {
    render(<ProposalEndBody proposal={proposal} />);
    expect(
      screen.getByText('決済が止まっている。取り込み済みの契約へ終了日を入れて閉じる。')
    ).toBeInTheDocument();
    expect(screen.getByText('終了日')).toBeInTheDocument();
    expect(screen.getByText('2025-06-10')).toBeInTheDocument();
    expect(screen.getByText('最後の決済の 1 か月後')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
});
