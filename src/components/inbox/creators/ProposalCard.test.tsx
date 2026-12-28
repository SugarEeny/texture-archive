import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ProposalCard, type ProposalCardActions } from './ProposalCard';
import type {
  PaymentContractDto,
  PaymentDto
} from '../../../../server/helpers/inbox/payments/paymentDtoTypes';
import type { PaymentProposal } from '../../../../server/helpers/inbox/payments/planPaymentProposals';
import type { PlanOptions } from '../../../utils/payments/planOptions';
import { proposalKey } from '../../../utils/payments/proposalView';

const payment = (id: number, over: Partial<PaymentDto> = {}): PaymentDto => ({
  id,
  platformId: 1,
  platform: 'サイト',
  paymentId: `pay-${id}`,
  paidAt: '2025-01-01T00:00:00.000Z',
  paidDay: `2025-0${id}-01`,
  amount: 1000,
  currency: 'JPY',
  payee: { externalId: 'p', name: 'P' },
  extra: null,
  receivedAt: '2025-01-01T00:00:00.000Z',
  contractId: null,
  skipped: false,
  ...over
});

const contract = (over: Partial<PaymentContractDto> = {}): PaymentContractDto => ({
  id: 7,
  cycle: 'monthly',
  startedAt: '2025-01-01',
  endedAt: null,
  amount: 1000,
  currency: 'JPY',
  planId: 10,
  dismissedEndDay: null,
  label: '山田太郎 / 基本',
  ...over
});

const PLAN_OPTIONS: PlanOptions = {
  options: [
    {
      choice: { source: 'master', id: 1 },
      key: 'master:1',
      section: 'master',
      name: '応援',
      fee: null,
      tag: null,
      muted: false
    }
  ],
  defaultChoice: null,
  aliases: new Map(),
  isEmpty: false
};

const newMonthly: PaymentProposal = {
  kind: 'new',
  cycle: 'monthly',
  startedAt: '2025-01-01',
  endedAt: '2025-04-01',
  amount: 1000,
  currency: 'JPY',
  paymentIds: [1, 2, 3]
};
const newOnce: PaymentProposal = {
  kind: 'new',
  cycle: 'once',
  startedAt: '2025-02-01',
  amount: 3000,
  currency: 'JPY',
  paymentIds: [2]
};
const extend: PaymentProposal = {
  kind: 'extend',
  contractId: 7,
  cycle: 'monthly',
  startedAt: '2025-01-01',
  endedAt: null,
  endUpdate: null,
  amount: 1000,
  currency: 'JPY',
  paymentIds: [3]
};
const end: PaymentProposal = {
  kind: 'end',
  contractId: 7,
  cycle: 'monthly',
  startedAt: '2025-01-01',
  endedAt: '2025-03-01',
  amount: 1000,
  currency: 'JPY',
  paymentIds: [1, 2]
};
const review: PaymentProposal = {
  kind: 'review',
  startedAt: '2025-01-01',
  amount: 1000,
  currency: 'JPY',
  paymentIds: [1, 2, 3],
  contractIds: [7, 8]
};

const PAYMENTS = [payment(1, { contractId: 7 }), payment(2, { contractId: 8 }), payment(3)];
const CONTRACTS = [contract(), contract({ id: 8, planId: 11, label: '山田太郎 / 別' })];

function renderCard(
  proposal: PaymentProposal,
  over: Partial<React.ComponentProps<typeof ProposalCard>> = {},
  overActions: Partial<ProposalCardActions> = {}
) {
  const actions: ProposalCardActions = {
    onDraftChange: vi.fn(),
    onConfirm: vi.fn(),
    onSkip: vi.fn(),
    onKeepOpen: vi.fn(),
    onCreatePlan: vi.fn(),
    ...overActions
  };
  render(
    <MemoryRouter>
      <ProposalCard
        proposal={proposal}
        payments={PAYMENTS}
        contracts={CONTRACTS}
        draft={{ plan: { source: 'master', id: 1 } }}
        planOptions={PLAN_OPTIONS}
        hasCreator
        actions={actions}
        {...over}
      />
    </MemoryRouter>
  );
  return actions;
}

describe('ProposalCard: onCreatePlan を持たない actions', () => {
  it('プランの選択肢に「プランを作る…」を出さない', async () => {
    renderCard(newMonthly, {}, { onCreatePlan: undefined });
    await userEvent.click(screen.getByRole('combobox', { name: 'プラン' }));
    expect(screen.queryByText('プランを作る…')).not.toBeInTheDocument();
  });
});

describe('ProposalCard: new', () => {
  it('見出し・副題・タグ「新規」と入力欄、下段に「取り込まない」「確定」を出す', () => {
    renderCard(newMonthly);
    expect(screen.getByText('2025-01-01 〜 2025-04-01')).toBeInTheDocument();
    expect(screen.getByText(/¥1,000 × 3 回 ・ 月額/)).toBeInTheDocument();
    expect(screen.getByText('新規')).toBeInTheDocument();
    expect(screen.getByLabelText('開始日')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '取り込まない' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '確定' })).toBeEnabled();
  });

  it('単発はタグ「単発」', () => {
    renderCard(newOnce);
    expect(screen.getByText('単発')).toBeInTheDocument();
    expect(screen.getByLabelText('日付')).toBeInTheDocument();
  });

  it('プランが未選択なら確定が押せず、「プランを選ぶと確定できる。」を警告色で出す', () => {
    renderCard(newMonthly, { draft: { plan: null } });
    expect(screen.getByRole('button', { name: '確定' })).toBeDisabled();
    const note = screen.getByText('プランを選ぶと確定できる。');
    expect(note.className).toContain('text-warning');
  });

  it('確定・取り込まない・下書きの変更・プランを作るを actions へ流す', async () => {
    const actions = renderCard(newMonthly);
    await userEvent.click(screen.getByRole('button', { name: '確定' }));
    expect(actions.onConfirm).toHaveBeenCalledWith(newMonthly);
    await userEvent.click(screen.getByRole('button', { name: '取り込まない' }));
    expect(actions.onSkip).toHaveBeenCalledWith(newMonthly);
    await userEvent.type(screen.getByLabelText('開始日'), '1');
    expect(actions.onDraftChange).toHaveBeenLastCalledWith(proposalKey(newMonthly), {
      startedAt: '2025-01-011'
    });
    await userEvent.click(screen.getByRole('combobox', { name: 'プラン' }));
    await userEvent.click(screen.getByRole('button', { name: 'プランを作る…' }));
    expect(actions.onCreatePlan).toHaveBeenCalledWith(proposalKey(newMonthly));
  });

  it('決済の一覧を開閉できる', async () => {
    renderCard(newMonthly);
    await userEvent.click(screen.getByRole('button', { name: '決済 3 件を見る' }));
    expect(screen.getByText('pay-1')).toBeInTheDocument();
  });
});

describe('ProposalCard: extend / end / review', () => {
  it('extend: タグ「既存の契約に追加」・追加先の契約（読むだけ）・確定', () => {
    renderCard(extend);
    expect(screen.getByText('既存の契約に追加')).toBeInTheDocument();
    expect(screen.getByText('追加先の契約')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '確定' })).toBeEnabled();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('end: 契約名 + 額の見出し・最後の決済日・「継続のままにする」「終了日を入れる」', async () => {
    const actions = renderCard(end);
    expect(screen.getByText('山田太郎 / 基本 ¥1,000')).toBeInTheDocument();
    expect(screen.getByText('2025-01-01 〜 継続中 ・ 最後の決済は 2025-02-01')).toBeInTheDocument();
    // タグ（種類）とボタンの 2 つ
    expect(screen.getAllByText('終了日を入れる')).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: '継続のままにする' }));
    expect(actions.onKeepOpen).toHaveBeenCalledWith(end);
    await userEvent.click(screen.getByRole('button', { name: '終了日を入れる' }));
    expect(actions.onConfirm).toHaveBeenCalledWith(end);
    expect(screen.queryByRole('button', { name: '取り込まない' })).not.toBeInTheDocument();
  });

  it('review: 警告枠・決済に契約名・サブスク契約を開くリンク・「取り込まない」（確定は無い）', async () => {
    const actions = renderCard(review);
    expect(screen.getByText('要確認')).toBeInTheDocument();
    expect(screen.getByTestId('proposal-card').className).toContain('border-warning');
    await userEvent.click(screen.getByRole('button', { name: '決済 3 件を見る' }));
    expect(screen.getByText('山田太郎 / 基本')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'サブスク契約を開く' })).toHaveAttribute(
      'href',
      '/master/subscription-contracts'
    );
    expect(screen.queryByRole('button', { name: '確定' })).not.toBeInTheDocument();
    expect(screen.queryByText(/単発として入れる/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '取り込まない' }));
    expect(actions.onSkip).toHaveBeenCalledWith(review);
  });

  it('review: 未取り込みが 0 なら「取り込まない」を出さない', () => {
    renderCard(review, { payments: PAYMENTS.map((p) => ({ ...p, contractId: 7 })) });
    expect(screen.queryByRole('button', { name: '取り込まない' })).not.toBeInTheDocument();
  });
});

describe('ProposalCard: 状態', () => {
  it('busy は操作を全部無効にする', () => {
    renderCard(newMonthly, { status: 'busy' });
    expect(screen.getByRole('button', { name: '確定' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '取り込まない' })).toBeDisabled();
    expect(screen.getByLabelText('開始日')).toBeDisabled();
  });

  it('confirmed は「確定済み」を出し、操作を無効にする', () => {
    renderCard(newMonthly, { status: 'confirmed' });
    expect(screen.getByText('確定済み')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '確定' })).toBeDisabled();
  });

  it('error はカード内の警告枠に文言を出す', () => {
    renderCard(newMonthly, { error: '同じ対象で期間が重複する契約があります' });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('同じ対象で期間が重複する契約があります');
    expect(alert.className).toContain('border-warning');
  });
});
