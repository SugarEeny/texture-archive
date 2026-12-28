import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { ManagedNavRow } from './ManagedNavRow';

const base = { testId: 'row', name: '行A', icon: <i />, active: false, onOpen: vi.fn() };

describe('ManagedNavRow', () => {
  it('行本体のクリックで開く。現在地なら aria-current が付く', async () => {
    const onOpen = vi.fn();
    render(<ManagedNavRow {...base} active onOpen={onOpen} />);
    const button = screen.getByRole('button', { name: '行A' });
    expect(button).toHaveAttribute('aria-current', 'page');
    await userEvent.click(button);
    expect(onOpen).toHaveBeenCalled();
  });

  // 他人の共有行など操作できない行に空の「…」を出さない
  it('menu が無ければ「…」を出さない', () => {
    render(<ManagedNavRow {...base} />);
    expect(screen.queryByRole('button', { name: '行A の操作' })).toBeNull();
  });

  it('menu があれば「…」から項目を選べる', async () => {
    const onSelect = vi.fn();
    render(
      <ManagedNavRow
        {...base}
        menu={<DropdownMenuItem onSelect={onSelect}>操作</DropdownMenuItem>}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: '行A の操作' }));
    await userEvent.click(await screen.findByText('操作'));
    expect(onSelect).toHaveBeenCalled();
  });
});
