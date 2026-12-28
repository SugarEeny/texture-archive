import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { KindSegment } from './KindSegment';

describe('KindSegment', () => {
  it('3 つの種類を radiogroup で並べ、選択中だけ aria-checked', () => {
    render(<KindSegment value='subscription' current='purchase' onChange={vi.fn()} />);
    expect(screen.getByRole('radiogroup', { name: '変える先の種類' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '購入' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('radio', { name: 'サブスク' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'SNS' })).toHaveAttribute('aria-checked', 'false');
  });

  it('未選択なら全部 aria-checked=false', () => {
    render(<KindSegment value={null} current='purchase' onChange={vi.fn()} />);
    for (const r of screen.getAllByRole('radio'))
      expect(r).toHaveAttribute('aria-checked', 'false');
  });

  it('押した種類で onChange を呼ぶ', async () => {
    const onChange = vi.fn();
    render(<KindSegment value={null} current='purchase' onChange={onChange} />);
    await userEvent.click(screen.getByRole('radio', { name: 'SNS' }));
    expect(onChange).toHaveBeenCalledWith('social_media');
  });

  it('今の種類は aria-disabled で選べない', async () => {
    const onChange = vi.fn();
    render(<KindSegment value={null} current='purchase' onChange={onChange} />);
    const cur = screen.getByRole('radio', { name: '購入' });
    expect(cur).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(cur);
    expect(onChange).not.toHaveBeenCalled();
  });
});
