import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProfileConfirmBar } from './ProfileConfirmBar';

function setup(over: Partial<React.ComponentProps<typeof ProfileConfirmBar>> = {}) {
  const onConfirm = vi.fn();
  render(
    <ProfileConfirmBar
      text='確定すると、アイコンを「A」へ反映します。'
      canConfirm
      isConfirming={false}
      onConfirm={onConfirm}
      {...over}
    />
  );
  return onConfirm;
}

describe('ProfileConfirmBar', () => {
  it('一文と主ボタン「この対応で確定」。押すと onConfirm', async () => {
    const onConfirm = setup();
    expect(screen.getByText('確定すると、アイコンを「A」へ反映します。')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'この対応で確定' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('対応が無い（canConfirm=false）・確定中はボタンを押せない', () => {
    setup({ canConfirm: false });
    expect(screen.getByRole('button', { name: 'この対応で確定' })).toBeDisabled();
  });

  it('対応が無いときは一文を警告の色で出す（押せない理由）', () => {
    setup({ canConfirm: false, text: '案内' });
    expect(screen.getByText('案内')).toHaveClass('text-warning');
  });

  it('確定中は「確定中…」で押せない', () => {
    setup({ isConfirming: true });
    expect(screen.getByRole('button', { name: '確定中…' })).toBeDisabled();
  });

  it('PC は inline のカード、SP は下端に固定（sticky・ボタンは全幅）', () => {
    const { unmount } = render(
      <ProfileConfirmBar text='x' canConfirm isConfirming={false} onConfirm={vi.fn()} />
    );
    expect(screen.getByTestId('profile-confirm-bar').className).not.toContain('sticky');
    unmount();
    render(
      <ProfileConfirmBar
        text='x'
        canConfirm
        isConfirming={false}
        onConfirm={vi.fn()}
        variant='fixed'
      />
    );
    expect(screen.getByTestId('profile-confirm-bar').className).toContain('sticky');
    expect(screen.getByRole('button', { name: 'この対応で確定' }).className).toContain('w-full');
  });

  it('一文が空なら帯ごと出さない', () => {
    setup({ text: '' });
    expect(screen.queryByTestId('profile-confirm-bar')).not.toBeInTheDocument();
  });
});
