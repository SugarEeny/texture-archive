import { describe, expect, it, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CollectedFilesDeleteDialog } from './CollectedFilesDeleteDialog';

async function renderDialog(
  props: Partial<React.ComponentProps<typeof CollectedFilesDeleteDialog>>
) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  await act(async () => {
    render(
      <CollectedFilesDeleteDialog
        open
        kind='delete'
        onConfirm={onConfirm}
        onCancel={onCancel}
        {...props}
      />
    );
  });
  return { onConfirm, onCancel };
}

describe('CollectedFilesDeleteDialog', () => {
  it('kind が null なら何も出さない', async () => {
    await renderDialog({ kind: null });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('kind=delete は U0 の削除確認文言を出す（採録は残る/再送されるに触れる）', async () => {
    await renderDialog({ kind: 'delete' });
    expect(
      screen.getByRole('heading', { name: '作品ファイルを削除しますか？' })
    ).toBeInTheDocument();
    expect(screen.getByText(/採録そのものは残ります/)).toBeInTheDocument();
    expect(screen.getByText(/採録し直すと作品ファイルは再送されます/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '削除する' })).toBeInTheDocument();
  });

  it('kind=discard は破棄用の文言を出す', async () => {
    await renderDialog({ kind: 'discard' });
    expect(
      screen.getByRole('heading', { name: '受信中の作品ファイルを破棄しますか？' })
    ).toBeInTheDocument();
    expect(screen.getByText(/採録そのものは残ります/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '破棄する' })).toBeInTheDocument();
  });

  it('確定とキャンセルがそれぞれ呼ばれる', async () => {
    const user = userEvent.setup();
    const { onConfirm, onCancel } = await renderDialog({ kind: 'delete' });

    await user.click(screen.getByRole('button', { name: '削除する' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('busy 中は両方のボタンを無効化する', async () => {
    await renderDialog({ kind: 'delete', busy: true });
    expect(screen.getByRole('button', { name: '削除する' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'キャンセル' })).toBeDisabled();
  });
});
