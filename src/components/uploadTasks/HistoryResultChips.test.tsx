import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HistoryResultChips } from './HistoryResultChips';

const counts = { all: 10, completed: 7, failed: 2, cancelled: 1 };

describe('HistoryResultChips', () => {
  it('4 つのチップを出し、選択中は aria-checked と primary-soft 面', () => {
    render(<HistoryResultChips value='failed' counts={counts} onChange={vi.fn()} />);
    expect(screen.getAllByRole('radio')).toHaveLength(4);
    const failed = screen.getByRole('radio', { name: /失敗/ });
    expect(failed).toHaveAttribute('aria-checked', 'true');
    expect(failed).toHaveClass('bg-primary-soft');
    expect(screen.getByRole('radio', { name: 'すべて' })).toHaveAttribute('aria-checked', 'false');
  });

  it('失敗が 1 件以上のときだけ件数を添える', () => {
    const { rerender } = render(
      <HistoryResultChips value='all' counts={counts} onChange={vi.fn()} />
    );
    expect(screen.getByRole('radio', { name: /失敗/ })).toHaveTextContent('失敗2');
    rerender(
      <HistoryResultChips value='all' counts={{ ...counts, failed: 0 }} onChange={vi.fn()} />
    );
    expect(screen.getByRole('radio', { name: /失敗/ })).toHaveTextContent(/^失敗$/);
  });

  it('押すと結果を渡す', async () => {
    const onChange = vi.fn();
    render(<HistoryResultChips value='all' counts={counts} onChange={onChange} />);
    await userEvent.click(screen.getByRole('radio', { name: '取り消し' }));
    expect(onChange).toHaveBeenCalledWith('cancelled');
  });
});
