import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CollectedFilterButton } from './CollectedFilterButton';
import type { CollectedListFilters } from '../../hooks/inbox/useCollectedList';

const FILTERS: CollectedListFilters = {
  platform: '',
  status: 'unlinked',
  q: '',
  sort: 'collected_desc'
};

function setup(filters: CollectedListFilters = FILTERS) {
  render(
    <CollectedFilterButton
      filters={filters}
      onChange={vi.fn()}
      counts={{ all: 3, unlinked: 2, linked: 1, broken: 0 }}
      platforms={[{ id: '1', name: 'サイトA' }]}
      total={2}
      loading={false}
    />
  );
  return userEvent.setup();
}

describe('CollectedFilterButton', () => {
  it('押すと開き、閉じるとボタンへフォーカスが戻る', async () => {
    const user = setup();
    const btn = screen.getByRole('button', { name: '絞り込み' });
    expect(btn).toHaveAttribute('aria-haspopup', 'dialog');
    expect(btn).toHaveAttribute('aria-expanded', 'false');
    await user.click(btn);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(btn).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(btn).toHaveFocus();
  });

  it('既定のままならバッジも適用中の aria-label も無い', () => {
    setup();
    expect(screen.getByRole('button', { name: '絞り込み' })).not.toHaveTextContent(/\d/);
  });

  it('条件があれば数バッジと「絞り込み（N件適用中）」が出る', () => {
    setup({ ...FILTERS, status: 'all', platform: 'サイトA' });
    const btn = screen.getByRole('button', { name: '絞り込み（2件適用中）' });
    expect(btn).toHaveTextContent('2');
  });
});
