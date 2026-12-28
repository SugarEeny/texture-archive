import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InboxFilterButton } from './InboxFilterButton';

function setup(count: number) {
  const renderDrawer = vi.fn((open: boolean, onOpenChange: (o: boolean) => void) =>
    open ? (
      <div role='dialog' aria-label='ドロワー'>
        <button type='button' onClick={() => onOpenChange(false)}>
          閉じる
        </button>
      </div>
    ) : null
  );
  render(<InboxFilterButton count={count} renderDrawer={renderDrawer} />);
  return { renderDrawer, user: userEvent.setup() };
}

describe('InboxFilterButton', () => {
  it('count 0 ならバッジも適用中の aria-label も無い', () => {
    setup(0);
    const btn = screen.getByRole('button', { name: '絞り込み' });
    expect(btn).not.toHaveTextContent(/\d/);
    expect(btn).toHaveAttribute('aria-haspopup', 'dialog');
  });

  it('count があれば数バッジと「絞り込み（N件適用中）」', () => {
    setup(2);
    const btn = screen.getByRole('button', { name: '絞り込み（2件適用中）' });
    expect(btn).toHaveTextContent('2');
  });

  it('押すと renderDrawer に open=true が渡り、閉じるとボタンへ戻る', async () => {
    const { renderDrawer, user } = setup(0);
    expect(renderDrawer).toHaveBeenLastCalledWith(false, expect.any(Function));
    const btn = screen.getByRole('button', { name: '絞り込み' });
    await user.click(btn);
    expect(renderDrawer).toHaveBeenLastCalledWith(true, expect.any(Function));
    expect(btn).toHaveAttribute('aria-expanded', 'true');
    await user.click(screen.getByRole('button', { name: '閉じる' }));
    expect(btn).toHaveAttribute('aria-expanded', 'false');
  });

  it('文字の span は @max-[20rem]:hidden で畳め、バッジはその外に残る', () => {
    setup(2);
    const btn = screen.getByRole('button', { name: '絞り込み（2件適用中）' });
    const label = screen.getByText('絞り込み');
    expect(label.tagName).toBe('SPAN');
    expect(label).toHaveClass('@max-[20rem]:hidden');
    const badge = screen.getByText('2');
    expect(label.contains(badge)).toBe(false);
    expect(btn.contains(badge)).toBe(true);
  });
});
