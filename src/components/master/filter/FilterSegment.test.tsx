import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FilterSegment } from './FilterSegment';

const options = [
  { value: null, label: 'すべて' },
  { value: 'yes', label: 'あり' },
  { value: 'no', label: 'なし' }
];

describe('FilterSegment', () => {
  it('radiogroup と各 radio を role・aria-checked 付きで描画する', () => {
    render(<FilterSegment label='別名' options={options} value='yes' onChange={vi.fn()} />);
    const group = screen.getByRole('radiogroup', { name: '別名' });
    expect(group).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'すべて' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('radio', { name: 'あり' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'なし' })).toHaveAttribute('aria-checked', 'false');
  });

  it('クリックした項目の value で onChange が呼ばれる', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<FilterSegment label='別名' options={options} value={null} onChange={onChange} />);
    await user.click(screen.getByRole('radio', { name: 'あり' }));
    expect(onChange).toHaveBeenCalledWith('yes');
  });

  it('「すべて」（value: null）をクリックすると onChange(null) が呼ばれる', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<FilterSegment label='別名' options={options} value='yes' onChange={onChange} />);
    await user.click(screen.getByRole('radio', { name: 'すべて' }));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('fill で全幅・高さ 36px になり、各項目が等分される', () => {
    render(<FilterSegment label='別名' options={options} value='yes' onChange={vi.fn()} fill />);
    const group = screen.getByRole('radiogroup', { name: '別名' });
    expect(group).toHaveClass('flex', 'h-9', 'w-full');
    expect(screen.getByRole('radio', { name: 'あり' })).toHaveClass('flex-1');
  });

  it('fill なしでは従来どおり inline-flex h-8', () => {
    render(<FilterSegment label='別名' options={options} value='yes' onChange={vi.fn()} />);
    const group = screen.getByRole('radiogroup', { name: '別名' });
    expect(group).toHaveClass('inline-flex', 'h-8');
    expect(group).not.toHaveClass('w-full');
  });

  it('tone=destructive の選択肢は checked のときだけ赤系になる', () => {
    const opts = [
      { value: 'a', label: '含む' },
      { value: 'b', label: '除外', tone: 'destructive' as const }
    ];
    const { rerender } = render(
      <FilterSegment label='x' options={opts} value='b' onChange={vi.fn()} />
    );
    expect(screen.getByRole('radio', { name: '除外' })).toHaveClass('text-destructive');
    expect(screen.getByRole('radio', { name: '含む' })).not.toHaveClass('text-primary');
    rerender(<FilterSegment label='x' options={opts} value='a' onChange={vi.fn()} />);
    expect(screen.getByRole('radio', { name: '除外' })).not.toHaveClass('text-destructive');
    expect(screen.getByRole('radio', { name: '含む' })).toHaveClass('text-primary');
  });

  it('size=sm で高さ 28px・text-xs になる（未指定は変わらない）', () => {
    const { rerender } = render(
      <FilterSegment label='x' options={options} value='yes' onChange={vi.fn()} size='sm' />
    );
    expect(screen.getByRole('radiogroup')).toHaveClass('h-7');
    expect(screen.getByRole('radio', { name: 'あり' })).toHaveClass('text-xs', 'px-3');
    rerender(<FilterSegment label='x' options={options} value='yes' onChange={vi.fn()} />);
    expect(screen.getByRole('radiogroup')).toHaveClass('h-8');
    expect(screen.getByRole('radio', { name: 'あり' })).toHaveClass('text-sm');
  });
});
