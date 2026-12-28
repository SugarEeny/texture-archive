import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { CreatorsEmptyState } from './CreatorsEmptyState';

describe('CreatorsEmptyState', () => {
  it('none: 注記 +「作品の取り込みへ」（/inbox へのリンク）', () => {
    render(
      <MemoryRouter>
        <CreatorsEmptyState kind='none' />
      </MemoryRouter>
    );
    expect(screen.getByText('取り込めるクリエイターはまだいません')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '作品の取り込みへ' })).toHaveAttribute(
      'href',
      '/inbox'
    );
    expect(screen.queryByText(/メタデータ/)).not.toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  it('filtered: 「絞り込みを外す」を押すと onClearFilters', async () => {
    const onClearFilters = vi.fn();
    render(<CreatorsEmptyState kind='filtered' onClearFilters={onClearFilters} />);
    expect(screen.getByText('条件に合うクリエイターはいません')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '絞り込みを外す' }));
    expect(onClearFilters).toHaveBeenCalledTimes(1);
  });

  it('allDone: 「処理済みも表示」のスイッチで onShowDoneChange', async () => {
    const onShowDoneChange = vi.fn();
    render(
      <CreatorsEmptyState kind='allDone' showDone={false} onShowDoneChange={onShowDoneChange} />
    );
    expect(screen.getByText('すべて処理済みです')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('switch', { name: '処理済みも表示' }));
    expect(onShowDoneChange).toHaveBeenCalledWith(true);
  });
});
