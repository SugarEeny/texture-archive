import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PlanConfirmBar } from './PlanConfirmBar';

function setup(over: Partial<React.ComponentProps<typeof PlanConfirmBar>> = {}) {
  const onConfirm = vi.fn();
  const view = render(
    <PlanConfirmBar
      creatorName='鬼針草'
      unregisteredCount={6}
      goneUnboundCount={0}
      changed={false}
      canConfirm
      isConfirming={false}
      onConfirm={onConfirm}
      {...over}
    />
  );
  return { onConfirm, ...view };
}

describe('PlanConfirmBar', () => {
  it('N>0: 「N 件をマスタに登録」と PC の説明。押すと onConfirm', async () => {
    const { onConfirm } = setup();
    expect(
      screen.getByText(/「鬼針草」に届いたプラン 6 件がまとめてマスタに登録される/)
    ).toBeInTheDocument();
    expect(screen.getByText(/以後に届くプランも自動で反映される/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '6 件をマスタに登録' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('SP（fixed）は名前を省いた説明で、sticky', () => {
    setup({ variant: 'fixed' });
    expect(screen.getByText(/^確定すると、届いたプラン 6 件がまとめて/)).toBeInTheDocument();
    expect(screen.getByTestId('plan-confirm-bar').className).toContain('sticky');
  });

  it('消えた未登録 M>0 は補足を出す', () => {
    setup({ goneUnboundCount: 2 });
    expect(screen.getByText('サイトから消えた 2 件も廃止済みで登録される')).toBeInTheDocument();
  });

  it('N=0 でも M>0 なら出る。ボタンは「この対応で反映」', () => {
    setup({ unregisteredCount: 0, goneUnboundCount: 2 });
    expect(screen.getByRole('button', { name: 'この対応で反映' })).toBeInTheDocument();
  });

  it('N=0・M=0 は、対応を変えたときだけ出る', () => {
    const { container, rerender } = setup({ unregisteredCount: 0 });
    expect(container).toBeEmptyDOMElement();
    rerender(
      <PlanConfirmBar
        creatorName='鬼針草'
        unregisteredCount={0}
        goneUnboundCount={0}
        changed
        canConfirm
        isConfirming={false}
        onConfirm={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: 'この対応で反映' })).toBeEnabled();
  });

  it('選択が無いときは、登録の説明の代わりに押せない理由を出す', () => {
    setup({ canConfirm: false, goneUnboundCount: 2 });
    expect(screen.getByText('先にマスタのクリエイターを選ぶか作ってください。')).toHaveClass(
      'text-warning'
    );
    expect(screen.queryByText(/がまとめてマスタに登録される/)).not.toBeInTheDocument();
    expect(screen.getByText('サイトから消えた 2 件も廃止済みで登録される')).toBeInTheDocument();
  });

  it('選択が無い・実行中は押せない', () => {
    const { rerender } = setup({ canConfirm: false });
    expect(screen.getByRole('button', { name: '6 件をマスタに登録' })).toBeDisabled();
    rerender(
      <PlanConfirmBar
        creatorName='鬼針草'
        unregisteredCount={6}
        goneUnboundCount={0}
        changed={false}
        canConfirm
        isConfirming
        onConfirm={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: '登録中…' })).toBeDisabled();
  });
});
