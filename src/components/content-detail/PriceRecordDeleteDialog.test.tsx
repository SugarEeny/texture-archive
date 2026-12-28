import { describe, expect, it, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PriceRecordDeleteDialog } from './PriceRecordDeleteDialog';
import type { ContentDetailPriceRecord } from '../../types/ui';

const PLAIN: ContentDetailPriceRecord = {
  id: 'p1',
  priceType: 'paid',
  price: '1320',
  currency: 'JPY',
  baseAmount: null,
  baseCurrency: 'JPY',
  note: null,
  acquiredAt: '2024-08-14T00:00:00.000Z',
  acquiredTimeKnown: false,
  expiresAt: null,
  subscriptionPlanName: null,
  collected: null
};

const FROM_COLLECTED: ContentDetailPriceRecord = {
  ...PLAIN,
  id: 'p2',
  collected: { id: 9, title: 'RJ01234567' }
};

async function renderDialog(props: Partial<React.ComponentProps<typeof PriceRecordDeleteDialog>>) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  await act(async () => {
    render(
      <PriceRecordDeleteDialog
        open
        target={PLAIN}
        onConfirm={onConfirm}
        onCancel={onCancel}
        {...props}
      />
    );
  });
  return { onConfirm, onCancel };
}

describe('PriceRecordDeleteDialog', () => {
  it('target が null なら何も出さない', async () => {
    await renderDialog({ target: null });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('見出しと本文を出す', async () => {
    await renderDialog({});
    expect(screen.getByRole('heading', { name: '価格記録を削除しますか？' })).toBeInTheDocument();
    expect(screen.getByText('購入 ¥1,320 · 2024/08/14 の記録を削除します。')).toBeInTheDocument();
  });

  it('警告枠は手入力の記録でも常に出る', async () => {
    await renderDialog({});
    expect(screen.getByText('この作品の支出として集計されなくなります。')).toBeVisible();
    expect(screen.getByText('この操作は元に戻せません。')).toBeVisible();
  });

  it('採録由来では題名入りの行が警告に増える', async () => {
    await renderDialog({ target: FROM_COLLECTED });
    expect(
      screen.getByText(
        '採録「RJ01234567」の「取り込み済み」の印が外れ、未取り込みに戻ります（取り込み直せます）。'
      )
    ).toBeVisible();
  });

  it('確定とキャンセルがそれぞれ呼ばれる', async () => {
    const user = userEvent.setup();
    const { onConfirm, onCancel } = await renderDialog({});

    await user.click(screen.getByRole('button', { name: '削除する' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('実行中は両ボタンとも押せない', async () => {
    await renderDialog({ busy: true });
    expect(screen.getByRole('button', { name: '削除する' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'キャンセル' })).toBeDisabled();
  });
});
