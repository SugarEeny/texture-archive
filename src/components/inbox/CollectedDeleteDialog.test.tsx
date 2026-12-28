import { describe, expect, it, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CollectedDeleteDialog } from './CollectedDeleteDialog';
import type { CollectedDeleteTarget } from '../../utils/collected/collectedDeletion';

const PLAIN: CollectedDeleteTarget = {
  kind: 'single',
  title: 'メイドと暮らそ♪くるみちゃんと一緒',
  keyLabel: 'DLsite · RJ243414',
  purchase: null,
  purchaseUnknown: false
};

const WITH_PURCHASE: CollectedDeleteTarget = {
  ...PLAIN,
  purchase: { purchasedAt: '2021/09/26 20:56', amount: '1,188 JPY', imported: true }
};

const BULK: CollectedDeleteTarget = {
  kind: 'bulk',
  count: 3,
  breakdown: { linked: 1, purchased: 1 }
};

async function renderDialog(props: Partial<React.ComponentProps<typeof CollectedDeleteDialog>>) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  await act(async () => {
    render(
      <CollectedDeleteDialog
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

describe('CollectedDeleteDialog', () => {
  it('target が null なら何も出さない', async () => {
    await renderDialog({ target: null });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('未紐付けの単品は警告枠を出さず、戻ってくることだけ伝える', async () => {
    await renderDialog({});
    expect(screen.getByRole('heading', { name: '採録を削除しますか？' })).toBeInTheDocument();
    expect(screen.getByText(/また採録すると、この行は戻ってきます/)).toBeInTheDocument();
    expect(screen.queryByText(/取り込み済み/)).not.toBeInTheDocument();
  });

  it('購入ありの単品は金額と「消えないもの」を警告枠で出す', async () => {
    await renderDialog({ target: WITH_PURCHASE });
    expect(screen.getByText(/2021\/09\/26 20:56 · 1,188 JPY/)).toBeInTheDocument();
    expect(screen.getByText(/作品側の鍵（DLsite · RJ243414）と価格記録は消えません/)).toBeVisible();
  });

  it('一括は件数を見出しと確定ボタンの両方に出す', async () => {
    await renderDialog({ target: BULK });
    expect(screen.getByRole('heading', { name: '3 件の採録を削除しますか？' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '3 件を削除する' })).toBeInTheDocument();
    expect(screen.getByText(/紐付け済み 1 件 · 購入あり 1 件 を含みます/)).toBeInTheDocument();
  });

  it('確定とキャンセルがそれぞれ呼ばれる', async () => {
    const user = userEvent.setup();
    const { onConfirm, onCancel } = await renderDialog({});

    await user.click(screen.getByRole('button', { name: '削除する' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('実行中は二度押しできない', async () => {
    await renderDialog({ busy: true });
    expect(screen.getByRole('button', { name: '削除する' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'キャンセル' })).toBeDisabled();
  });
});
