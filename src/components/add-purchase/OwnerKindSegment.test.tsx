import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OwnerKindSegment } from './OwnerKindSegment';

describe('OwnerKindSegment', () => {
  it('選択中の種類だけ aria-checked になる', () => {
    render(<OwnerKindSegment value='author' onChange={vi.fn()} />);
    expect(screen.getByRole('radiogroup', { name: '入力する種類' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '作者' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'パブリッシャー' })).toHaveAttribute(
      'aria-checked',
      'false'
    );
  });

  it('押した種類で onChange が呼ばれる', async () => {
    const onChange = vi.fn();
    render(<OwnerKindSegment value='publisher' onChange={onChange} />);
    await userEvent.click(screen.getByRole('radio', { name: '作者' }));
    expect(onChange).toHaveBeenCalledWith('author');
  });
});
