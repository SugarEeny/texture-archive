import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PeopleViewToggle } from './PeopleViewToggle';

describe('PeopleViewToggle', () => {
  it('現在の表示形式が押下状態(aria-pressed)で表現される', () => {
    render(<PeopleViewToggle value='list' onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'リスト表示' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: 'カード表示' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
  });

  it('カード表示ボタンを押すと onChange("card") が呼ばれる', async () => {
    const onChange = vi.fn();
    render(<PeopleViewToggle value='list' onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'カード表示' }));
    expect(onChange).toHaveBeenCalledWith('card');
  });

  it('リスト表示ボタンを押すと onChange("list") が呼ばれる', async () => {
    const onChange = vi.fn();
    render(<PeopleViewToggle value='card' onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'リスト表示' }));
    expect(onChange).toHaveBeenCalledWith('list');
  });
});
