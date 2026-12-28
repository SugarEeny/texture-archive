import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MasterSortSelect } from './MasterSortSelect';

const options = [
  { key: 'name', label: '名前順' },
  { key: 'usageCount', label: '使用件数順' }
];

describe('MasterSortSelect', () => {
  it('トリガーがレンダリングされる', () => {
    render(<MasterSortSelect options={options} sortKey={null} sortDir='asc' onToggle={vi.fn()} />);
    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });

  it('オプションを選択すると onToggle が呼ばれる', async () => {
    const onToggle = vi.fn();
    render(<MasterSortSelect options={options} sortKey={null} sortDir='asc' onToggle={onToggle} />);
    await userEvent.click(screen.getByRole('combobox'));
    await userEvent.click(screen.getByRole('option', { name: '名前順' }));
    expect(onToggle).toHaveBeenCalledWith('name');
  });

  it('sortKey に対応するラベルがトリガーに表示される', () => {
    render(
      <MasterSortSelect options={options} sortKey='usageCount' sortDir='asc' onToggle={vi.fn()} />
    );
    expect(screen.getByRole('combobox')).toHaveTextContent('使用件数順');
  });
});
