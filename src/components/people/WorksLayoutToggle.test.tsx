import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { WorksLayoutToggle } from './WorksLayoutToggle';

describe('WorksLayoutToggle', () => {
  it('2 つのボタンに aria-label と title が付く', () => {
    render(<WorksLayoutToggle value='card' onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'カード表示' })).toHaveAttribute(
      'title',
      'カード表示'
    );
    expect(screen.getByRole('button', { name: 'ギャラリー表示' })).toHaveAttribute(
      'title',
      'ギャラリー表示'
    );
  });

  it('value の側だけ aria-pressed=true で選択色になる', () => {
    render(<WorksLayoutToggle value='gallery' onChange={vi.fn()} />);
    const card = screen.getByRole('button', { name: 'カード表示' });
    const gallery = screen.getByRole('button', { name: 'ギャラリー表示' });
    expect(gallery).toHaveAttribute('aria-pressed', 'true');
    expect(gallery.className).toContain('bg-primary-soft');
    expect(card).toHaveAttribute('aria-pressed', 'false');
    expect(card.className).toContain('hover:bg-accent');
  });

  it('別の側を押すと onChange がその値で呼ばれる', () => {
    const onChange = vi.fn();
    render(<WorksLayoutToggle value='card' onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'ギャラリー表示' }));
    expect(onChange).toHaveBeenCalledWith('gallery');
  });

  it('同じ値を押しても onChange を呼ばない', () => {
    const onChange = vi.fn();
    render(<WorksLayoutToggle value='card' onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'カード表示' }));
    expect(onChange).not.toHaveBeenCalled();
  });
});
