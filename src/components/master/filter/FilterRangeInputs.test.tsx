import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FilterRangeInputs } from './FilterRangeInputs';

describe('FilterRangeInputs', () => {
  it('下限・上限の値を表示する', () => {
    render(<FilterRangeInputs label='金額' unit='¥' min={500} max={2000} onChange={vi.fn()} />);
    expect(screen.getByRole('textbox', { name: '金額の下限' })).toHaveValue('500');
    expect(screen.getByRole('textbox', { name: '金額の上限' })).toHaveValue('2000');
  });

  it('下限を入力すると onChange(min, max) が呼ばれる（上限は現在値のまま）', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<FilterRangeInputs label='金額' unit='¥' min={null} max={2000} onChange={onChange} />);
    await user.type(screen.getByRole('textbox', { name: '金額の下限' }), '5');
    expect(onChange).toHaveBeenLastCalledWith(5, 2000);
  });

  it('上限を入力すると onChange(min, max) が呼ばれる（下限は現在値のまま）', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<FilterRangeInputs label='金額' unit='¥' min={500} max={null} onChange={onChange} />);
    await user.type(screen.getByRole('textbox', { name: '金額の上限' }), '9');
    expect(onChange).toHaveBeenLastCalledWith(500, 9);
  });

  it('空欄にすると null になる', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<FilterRangeInputs label='金額' unit='¥' min={500} max={2000} onChange={onChange} />);
    await user.clear(screen.getByRole('textbox', { name: '金額の下限' }));
    expect(onChange).toHaveBeenLastCalledWith(null, 2000);
  });

  it('数値として読めない入力は null になる', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<FilterRangeInputs label='金額' unit='¥' min={null} max={null} onChange={onChange} />);
    await user.type(screen.getByRole('textbox', { name: '金額の下限' }), 'abc');
    expect(onChange).toHaveBeenLastCalledWith(null, null);
  });

  it('unit を前置として表示する', () => {
    render(<FilterRangeInputs label='金額' unit='¥' min={null} max={null} onChange={vi.fn()} />);
    expect(screen.getAllByText('¥')).toHaveLength(2);
  });
});
