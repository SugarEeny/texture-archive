import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ProposalExtendBody } from './ProposalExtendBody';
import type { PaymentContractDto } from '../../../../server/helpers/inbox/payments/paymentDtoTypes';
import type { PaymentProposal } from '../../../../server/helpers/inbox/payments/planPaymentProposals';

type Extend = Extract<PaymentProposal, { kind: 'extend' }>;

const proposal: Extend = {
  kind: 'extend',
  contractId: 1,
  cycle: 'monthly',
  startedAt: '2025-01-15',
  endedAt: null,
  endUpdate: null,
  amount: 500,
  currency: 'JPY',
  paymentIds: [8, 9]
};

const contract = (over: Partial<PaymentContractDto> = {}): PaymentContractDto => ({
  id: 1,
  cycle: 'monthly',
  startedAt: '2025-01-15',
  endedAt: null,
  amount: 500,
  currency: 'JPY',
  planId: 10,
  dismissedEndDay: null,
  label: '山田太郎 / スタンダード',
  ...over
});

describe('ProposalExtendBody', () => {
  it('追加先の契約を読むだけで出す（表示名 + 額 + 期間）。セレクトや「この契約に結ぶ」は無い', () => {
    render(<ProposalExtendBody proposal={proposal} contracts={[contract()]} />);
    expect(screen.getByText('追加先の契約')).toBeInTheDocument();
    expect(
      screen.getByText('山田太郎 / スタンダード ¥500 ・ 2025-01-15 〜 継続中')
    ).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('終わりのある契約は期間にその日を出す', () => {
    render(
      <ProposalExtendBody proposal={proposal} contracts={[contract({ endedAt: '2025-03-15' })]} />
    );
    expect(screen.getByText(/2025-01-15 〜 2025-03-15/)).toBeInTheDocument();
  });

  it('別プランの契約と期間が重なれば、操作の無い注記を出す', () => {
    const other = contract({
      id: 2,
      planId: 11,
      startedAt: '2025-03-01',
      amount: 1500,
      label: '山田太郎 / プレミアム'
    });
    render(<ProposalExtendBody proposal={proposal} contracts={[contract(), other]} />);
    const note = screen.getByTestId('extend-overlap-note');
    expect(note).toHaveTextContent(
      '別の契約「山田太郎 / プレミアム ¥1,500 ・ 2025-03-01 〜 継続中」と期間が重なる'
    );
    expect(note.className).toContain('border-warning');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('重ならなければ注記を出さない。契約が見つからなくても落ちない', () => {
    const { rerender } = render(
      <ProposalExtendBody proposal={proposal} contracts={[contract()]} />
    );
    expect(screen.queryByTestId('extend-overlap-note')).not.toBeInTheDocument();
    rerender(<ProposalExtendBody proposal={proposal} contracts={[]} />);
    expect(screen.getByText('追加先の契約')).toBeInTheDocument();
  });
});
