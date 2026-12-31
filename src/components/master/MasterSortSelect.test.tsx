import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { countSortChoices, textSortChoices } from '@/utils/masterSort';
import { MasterSortSelect } from './MasterSortSelect';

const options = [...textSortChoices('name', '名前'), ...countSortChoices('usageCount', '件数')];

describe('MasterSortSelect', () => {
  it('何も選んでいなければ「並び替え」と出す', () => {
    render(<MasterSortSelect options={options} sortKey={null} sortDir='asc' onChange={vi.fn()} />);
    expect(screen.getByRole('combobox')).toHaveTextContent('並び替え');
  });

  it('1 回選ぶだけで、項目と向きの両方が決まる', async () => {
    const onChange = vi.fn();
    render(<MasterSortSelect options={options} sortKey={null} sortDir='asc' onChange={onChange} />);
    await userEvent.click(screen.getByRole('combobox'));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      '名前の昇順',
      '名前の降順',
      '件数が多い順',
      '件数が少ない順'
    ]);
    await userEvent.click(screen.getByRole('option', { name: '件数が多い順' }));
    expect(onChange).toHaveBeenCalledWith('usageCount', 'desc');
  });

  it('同じ項目でも、向きに合うほうを選択中として出す', () => {
    render(<MasterSortSelect options={options} sortKey='name' sortDir='desc' onChange={vi.fn()} />);
    expect(screen.getByRole('combobox')).toHaveTextContent('名前の降順');
  });
});
