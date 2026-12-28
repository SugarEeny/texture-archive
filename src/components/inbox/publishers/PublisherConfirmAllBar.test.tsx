import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PublisherConfirmAllBar } from './PublisherConfirmAllBar';

function setup(over: Partial<React.ComponentProps<typeof PublisherConfirmAllBar>> = {}) {
  const onConfirmAll = vi.fn();
  const view = render(
    <PublisherConfirmAllBar
      count={3}
      noCandidate={2}
      progress={null}
      onConfirmAll={onConfirmAll}
      {...over}
    />
  );
  return { onConfirmAll, view, user: userEvent.setup() };
}

describe('PublisherConfirmAllBar', () => {
  it('N=0 で実行中でもなければ何も出さない', () => {
    const { view } = setup({ count: 0 });
    expect(view.container).toBeEmptyDOMElement();
  });

  it('PC: 説明文と、候補のある N 件をまとめて確定するボタン', async () => {
    const { onConfirmAll, user } = setup();
    expect(
      screen.getByText(/名前（本名 → 別名）で引けた 3 件を、選ばれているパブリッシャーに結びます/)
    ).toBeInTheDocument();
    expect(screen.getByText(/「候補なし」の 2 件は含みません/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '候補のある 3 件をまとめて確定' }));
    expect(onConfirmAll).toHaveBeenCalledTimes(1);
  });

  it('候補なしが 0 件なら「含みません」は書かない', () => {
    setup({ noCandidate: 0 });
    expect(screen.queryByText(/含みません/)).toBeNull();
  });

  it('SP（fixed）: 下端に固定し「候補なしの M 件は含みません」と全幅のボタン', () => {
    setup({ variant: 'fixed' });
    expect(screen.getByText('候補なしの 2 件は含みません')).toBeInTheDocument();
    expect(screen.getByTestId('publisher-confirm-all-bar').className).toContain('sticky');
    expect(screen.getByRole('button').className).toContain('w-full');
  });

  it('実行中は「k / n 件を確定」と進捗バーを出し、押せない', () => {
    setup({ progress: { done: 1, total: 3 } });
    expect(screen.getByText('1 / 3 件を確定')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '33');
    expect(screen.getByRole('button')).toBeDisabled();
  });

  it('実行中は N が 0 になっても帯を出し続ける', () => {
    setup({ count: 0, progress: { done: 3, total: 3 } });
    expect(screen.getByText('3 / 3 件を確定')).toBeInTheDocument();
  });
});
