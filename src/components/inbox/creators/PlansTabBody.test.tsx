import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { CollectedPlanDto } from '../../../../server/helpers/inbox/payments/paymentDtoTypes';
import { createMockCreatorInboxItem as mk } from '../../../test-utils/mockCreatorInboxItem';
import { PlansTabBody } from './PlansTabBody';

const plan = (id: number): CollectedPlanDto => ({
  id,
  name: `プラン${id}`,
  fee: 500,
  currency: 'JPY',
  description: null,
  adult: null,
  supporting: false,
  gone: false,
  planId: null,
  imageUrl: null
});

const idle = {
  confirm: vi.fn(),
  resetOutcome: vi.fn(),
  isConfirming: false,
  message: null,
  error: null
};

function setup(
  planOver: Partial<NonNullable<ReturnType<typeof mk>['plans']>> = {},
  props: Partial<React.ComponentProps<typeof PlansTabBody>> = {}
) {
  const item = mk({
    plans: {
      planCount: 2,
      unregisteredCount: 2,
      goneUnboundCount: 0,
      plans: [plan(1), plan(2)],
      ...planOver
    }
  });
  render(
    <MemoryRouter>
      <PlansTabBody item={item} tab={idle} canConfirm changed={false} {...props} />
    </MemoryRouter>
  );
}

describe('PlansTabBody', () => {
  it('届いたプランを出す。欄は補足の一文を出さない（hint=null）', () => {
    localStorage.clear();
    setup();
    expect(screen.getAllByText('プラン1').length).toBeGreaterThan(0);
    expect(screen.queryByText(/案のカードで選んで/)).not.toBeInTheDocument();
  });

  it('確定の帯は「N 件をマスタに登録」。押すと tab.confirm', async () => {
    const confirm = vi.fn();
    setup({}, { tab: { ...idle, confirm } });
    await userEvent.click(screen.getByRole('button', { name: '2 件をマスタに登録' }));
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('マスタのクリエイター未選択（canConfirm=false）は確定できない', () => {
    setup({}, { canConfirm: false });
    expect(screen.getByRole('button', { name: '2 件をマスタに登録' })).toBeDisabled();
  });

  it('全件登録済みで対応も変えていなければ確定の帯は出ない', () => {
    setup({ unregisteredCount: 0, goneUnboundCount: 0 });
    expect(screen.queryByTestId('plan-confirm-bar')).not.toBeInTheDocument();
  });

  it('消えた未登録だけなら帯は出て、補足と「この対応で反映」', () => {
    setup({ unregisteredCount: 0, goneUnboundCount: 2 });
    expect(screen.getByText('サイトから消えた 2 件も廃止済みで登録される')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'この対応で反映' })).toBeInTheDocument();
  });

  it('対応を変えたときは未登録が無くても帯が出る', () => {
    setup({ unregisteredCount: 0 }, { changed: true });
    expect(screen.getByRole('button', { name: 'この対応で反映' })).toBeInTheDocument();
  });

  it('結果は status、失敗は alert に出す', () => {
    setup({}, { tab: { ...idle, message: '2 件をマスタに反映しました' } });
    expect(screen.getByRole('status')).toHaveTextContent('2 件をマスタに反映しました');
  });

  it('失敗は alert に出す', () => {
    setup({}, { tab: { ...idle, error: '届いたプランがありません' } });
    expect(screen.getByRole('alert')).toHaveTextContent('届いたプランがありません');
  });

  it('SP は確定の帯が下端に固定（sticky）', () => {
    setup({}, { variant: 'sp' });
    expect(screen.getByTestId('plan-confirm-bar').className).toContain('sticky');
  });

  it('プランが届いていない人は空の注記', () => {
    render(
      <PlansTabBody item={mk({ plans: null })} tab={idle} canConfirm={false} changed={false} />
    );
    expect(screen.getByText('プランはまだ届いていません')).toBeInTheDocument();
  });
});
