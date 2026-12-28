import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { PublishersEmptyState } from './PublishersEmptyState';

const renderIt = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('PublishersEmptyState', () => {
  it('none: 届いていない。次の一手は作品の取り込みへ', () => {
    renderIt(<PublishersEmptyState kind='none' />);
    expect(screen.getByText('取り込めるパブリッシャーはまだありません')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '作品の取り込みへ' })).toHaveAttribute(
      'href',
      '/inbox'
    );
  });

  it('filtered: 検索で 0 件。次の一手は検索を消す', async () => {
    const onClearSearch = vi.fn();
    renderIt(<PublishersEmptyState kind='filtered' onClearSearch={onClearSearch} />);
    await userEvent.click(screen.getByRole('button', { name: '検索を消す' }));
    expect(onClearSearch).toHaveBeenCalledTimes(1);
  });

  it('allDone: すべて確定済み。次の一手は確定済みも表示のスイッチ', async () => {
    const onShowConfirmedChange = vi.fn();
    renderIt(
      <PublishersEmptyState
        kind='allDone'
        showConfirmed={false}
        onShowConfirmedChange={onShowConfirmedChange}
      />
    );
    expect(screen.getByText('すべて確定済みです')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('switch', { name: '確定済みも表示' }));
    expect(onShowConfirmedChange).toHaveBeenCalledWith(true);
  });
});
