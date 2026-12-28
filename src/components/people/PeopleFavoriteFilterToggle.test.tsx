import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PeopleFavoriteFilterToggle } from './PeopleFavoriteFilterToggle';

describe('PeopleFavoriteFilterToggle', () => {
  it('現在の状態を aria-pressed で表す', () => {
    const { rerender } = render(<PeopleFavoriteFilterToggle value={false} onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'お気に入りのみ表示' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );

    rerender(<PeopleFavoriteFilterToggle value onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'お気に入りのみ表示' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('クリックで反転後の値を渡す', async () => {
    const onChange = vi.fn();
    render(<PeopleFavoriteFilterToggle value={false} onChange={onChange} />);

    await userEvent.click(screen.getByRole('button'));

    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('ON のときクリックで false を渡す', async () => {
    const onChange = vi.fn();
    render(<PeopleFavoriteFilterToggle value onChange={onChange} />);

    await userEvent.click(screen.getByRole('button'));

    expect(onChange).toHaveBeenCalledWith(false);
  });
});
