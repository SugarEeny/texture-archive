import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ClearAllConfirmDialog } from './ClearAllConfirmDialog';

describe('ClearAllConfirmDialog', () => {
  it('文言を出し、クリア / キャンセルがそれぞれのコールバックを呼ぶ', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<ClearAllConfirmDialog open onConfirm={onConfirm} onCancel={onCancel} />);
    expect(screen.getByText('入力をすべてクリア')).toBeInTheDocument();
    expect(screen.getByText(/元に戻せません/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'クリア' }));
    await userEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('open=false なら何も出さない', () => {
    render(<ClearAllConfirmDialog open={false} onConfirm={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.queryByText('入力をすべてクリア')).toBeNull();
  });
});
