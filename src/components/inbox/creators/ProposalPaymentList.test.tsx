import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProposalPaymentList, type ProposalPaymentRow } from './ProposalPaymentList';

const row = (n: number, over: Partial<ProposalPaymentRow> = {}): ProposalPaymentRow => ({
  id: n,
  paidDay: `2025-0${Math.min(n, 9)}-01`,
  paymentId: `pay-${n}`,
  amount: 1500,
  currency: 'JPY',
  contractId: null,
  ...over
});
const rows = (count: number) => Array.from({ length: count }, (_, i) => row(i + 1));

describe('ProposalPaymentList', () => {
  it('閉じているときは「決済 N 件を見る」だけ。押すと行が出て「閉じる」になる', async () => {
    render(<ProposalPaymentList payments={rows(2)} />);
    const toggle = screen.getByRole('button', { name: '決済 2 件を見る' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('pay-1')).not.toBeInTheDocument();

    await userEvent.click(toggle);
    expect(screen.getByRole('button', { name: '決済 2 件を閉じる' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    expect(screen.getByText('pay-1')).toBeInTheDocument();
    expect(screen.getByText('pay-2')).toBeInTheDocument();
  });

  it('行は 日付 / 決済 ID / 金額。新しい日付が上', async () => {
    render(<ProposalPaymentList payments={[row(1), row(3), row(2)]} />);
    await userEvent.click(screen.getByRole('button', { name: /を見る/ }));
    const items = screen.getAllByRole('listitem');
    expect(items.map((i) => i.textContent)).toEqual([
      '2025-03-01pay-3¥1,500',
      '2025-02-01pay-2¥1,500',
      '2025-01-01pay-1¥1,500'
    ]);
  });

  it('多いときは先頭 3 件 + 「… 残り N 件」。押すと全部出る', async () => {
    render(<ProposalPaymentList payments={rows(8)} />);
    await userEvent.click(screen.getByRole('button', { name: '決済 8 件を見る' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    const more = screen.getByRole('button', { name: '… 残り 5 件' });
    await userEvent.click(more);
    expect(screen.getAllByRole('listitem')).toHaveLength(8);
    expect(screen.queryByRole('button', { name: /残り/ })).not.toBeInTheDocument();
  });

  it('3 件以下なら「残り」を出さない', async () => {
    render(<ProposalPaymentList payments={rows(3)} />);
    await userEvent.click(screen.getByRole('button', { name: /を見る/ }));
    expect(screen.queryByText(/残り/)).not.toBeInTheDocument();
  });

  it('金額 0 も通貨付きで出す', async () => {
    render(<ProposalPaymentList payments={[row(1, { amount: 0 })]} />);
    await userEvent.click(screen.getByRole('button', { name: /を見る/ }));
    expect(screen.getByText('JPY 0')).toBeInTheDocument();
  });

  it('契約の表示名（review 用）: contractLabels があれば、結ばれた決済の行に出す', async () => {
    const labels = new Map([[7, '山田太郎 / スタンダード']]);
    render(
      <ProposalPaymentList payments={[row(1, { contractId: 7 }), row(2)]} contractLabels={labels} />
    );
    await userEvent.click(screen.getByRole('button', { name: /を見る/ }));
    const items = screen.getAllByRole('listitem');
    expect(within(items[1]).getByText('山田太郎 / スタンダード')).toBeInTheDocument();
    expect(within(items[0]).queryByText(/山田太郎/)).not.toBeInTheDocument();
  });

  it('actions を開閉ボタンの右に置く', () => {
    render(<ProposalPaymentList payments={rows(1)} actions={<button>確定</button>} />);
    expect(screen.getByRole('button', { name: '確定' })).toBeInTheDocument();
  });
});
