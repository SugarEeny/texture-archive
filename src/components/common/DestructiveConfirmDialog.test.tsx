import { describe, expect, it, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DestructiveConfirmDialog } from './DestructiveConfirmDialog';

async function renderDialog(props: Partial<React.ComponentProps<typeof DestructiveConfirmDialog>>) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  await act(async () => {
    render(
      <DestructiveConfirmDialog
        open
        heading='見出し'
        body={['本文1', '本文2']}
        warning={['警告文']}
        confirmLabel='削除'
        onConfirm={onConfirm}
        onCancel={onCancel}
        {...props}
      />
    );
  });
  return { onConfirm, onCancel };
}

describe('DestructiveConfirmDialog', () => {
  it('見出し・本文の各行・警告・確定ボタンの文言を出す', async () => {
    await renderDialog({});
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '見出し' })).toBeInTheDocument();
    expect(screen.getByText('本文1')).toBeInTheDocument();
    expect(screen.getByText('本文2')).toBeInTheDocument();
    expect(screen.getByText('警告文')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '削除' })).toBeInTheDocument();
  });

  it('警告の複数行はそれぞれ段落として出す', async () => {
    await renderDialog({ warning: ['警告1', '警告2'] });
    expect(screen.getByText('警告1').tagName).toBe('P');
    expect(screen.getByText('警告2').tagName).toBe('P');
  });

  it('警告が null なら警告枠を出さない', async () => {
    await renderDialog({ warning: null });
    expect(screen.queryByText('警告文')).not.toBeInTheDocument();
  });

  it('確定とキャンセルがそれぞれ呼ばれる', async () => {
    const user = userEvent.setup();
    const { onConfirm, onCancel } = await renderDialog({});
    await user.click(screen.getByRole('button', { name: '削除' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('実行中は二度押しできない', async () => {
    await renderDialog({ busy: true });
    expect(screen.getByRole('button', { name: '削除' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'キャンセル' })).toBeDisabled();
  });
});
