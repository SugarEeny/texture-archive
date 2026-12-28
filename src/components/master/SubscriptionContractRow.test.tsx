import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SubscriptionContractRow } from './SubscriptionContractRow';
import type { SubscriptionContract } from '@/services/api';

function contract(overrides: Partial<SubscriptionContract> = {}): SubscriptionContract {
  return {
    id: 1,
    targetKind: 'plan',
    targetId: 3,
    targetName: '作者A / プレミアム',
    planId: 3,
    platformId: null,
    planArchived: false,
    amount: 500,
    currency: 'JPY',
    baseAmount: 500,
    baseCurrency: 'JPY',
    cycle: 'monthly',
    startedAt: '2026-03-01',
    endedAt: null,
    note: null,
    source: 'manual',
    externalRef: null,
    paymentCount: 0,
    ...overrides
  };
}

const defaultProps = {
  contract: contract(),
  onOpen: vi.fn()
};

describe('SubscriptionContractRow', () => {
  // 表示名はサーバーが組み立て済み（プランは「作者名 / プラン名」）
  it('対象・金額・周期・期間を表示する', () => {
    render(<SubscriptionContractRow {...defaultProps} />);
    expect(screen.getByText(/作者A \/ プレミアム/)).toBeInTheDocument();
    expect(screen.getByText(/¥500/)).toBeInTheDocument();
    expect(screen.getByText(/月額/)).toBeInTheDocument();
    expect(screen.getByText(/2026-03-01 〜 継続中/)).toBeInTheDocument();
  });

  it('解約日が無ければ「継続中」バッジを出す', () => {
    render(<SubscriptionContractRow {...defaultProps} />);
    expect(screen.getByText('継続中')).toBeInTheDocument();
    expect(screen.queryByText('終了')).not.toBeInTheDocument();
  });

  it('解約日があれば「終了」バッジを出す', () => {
    render(
      <SubscriptionContractRow {...defaultProps} contract={contract({ endedAt: '2026-06-30' })} />
    );
    expect(screen.getByText('終了')).toBeInTheDocument();
    expect(screen.queryByText('継続中')).not.toBeInTheDocument();
    expect(screen.getByText(/2026-03-01 〜 2026-06-30/)).toBeInTheDocument();
  });

  // 単発は期間を持たないので、継続中/終了のどちらを出しても嘘になる
  it('単発は継続中/終了のバッジを出さない', () => {
    render(<SubscriptionContractRow {...defaultProps} contract={contract({ cycle: 'once' })} />);
    expect(screen.queryByText('継続中')).not.toBeInTheDocument();
    expect(screen.queryByText('終了')).not.toBeInTheDocument();
    expect(screen.getByText(/単発/)).toBeInTheDocument();
  });

  // 過去契約の編集は許すが、廃止プラン相手だと分かるようにしておく
  it('廃止済みプランの契約はそれと分かるバッジを出す', () => {
    render(
      <SubscriptionContractRow {...defaultProps} contract={contract({ planArchived: true })} />
    );
    expect(screen.getByText('廃止プラン')).toBeInTheDocument();
  });

  // 決済履歴から取り込んだ契約の印（手入力には付けない）。状態タグの後ろに並ぶ
  it('決済から取り込んだ契約（source=inbox）は「決済から」の印を状態タグの後ろに出す', () => {
    render(<SubscriptionContractRow {...defaultProps} contract={contract({ source: 'inbox' })} />);
    const mark = screen.getByText('決済から');
    const status = screen.getByText('継続中');
    expect(mark).toBeInTheDocument();
    expect(status.compareDocumentPosition(mark) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('手入力・メール由来の契約には「決済から」を出さない', () => {
    const { rerender } = render(<SubscriptionContractRow {...defaultProps} />);
    expect(screen.queryByText('決済から')).not.toBeInTheDocument();
    rerender(
      <SubscriptionContractRow {...defaultProps} contract={contract({ source: 'email' })} />
    );
    expect(screen.queryByText('決済から')).not.toBeInTheDocument();
  });

  it('廃止されていなければバッジを出さない', () => {
    render(<SubscriptionContractRow {...defaultProps} />);
    expect(screen.queryByText('廃止プラン')).not.toBeInTheDocument();
  });

  it('メモがあれば表示する', () => {
    render(
      <SubscriptionContractRow {...defaultProps} contract={contract({ note: '年末に見直す' })} />
    );
    expect(screen.getByText(/年末に見直す/)).toBeInTheDocument();
  });

  // 行そのものが 1 つのボタン。編集・削除はダイアログの中にあるので、行には出さない
  it('行を押すと、その契約を渡して onOpen が呼ばれる', async () => {
    const onOpen = vi.fn();
    const target = contract({ id: 7 });
    render(<SubscriptionContractRow {...defaultProps} contract={target} onOpen={onOpen} />);
    await userEvent.click(screen.getByRole('button', { name: /作者A \/ プレミアム/ }));
    expect(onOpen).toHaveBeenCalledOnce();
    expect(onOpen).toHaveBeenCalledWith(target);
  });

  it('行の中のボタンは 1 つだけで、「編集」「削除」ボタンは出ない', () => {
    render(<SubscriptionContractRow {...defaultProps} />);
    expect(within(screen.getByRole('listitem')).getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: '編集' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });
});
