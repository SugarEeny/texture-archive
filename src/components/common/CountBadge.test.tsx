import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CountBadge } from './CountBadge';

describe('CountBadge', () => {
  it('件数を出す', () => {
    render(<CountBadge count={12} />);
    expect(screen.getByText('12')).toBeInTheDocument();
  });

  it('0 は何も描かない', () => {
    const { container } = render(<CountBadge count={0} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('現在地の行では地を bg-card、それ以外は bg-muted にする', () => {
    const { rerender } = render(<CountBadge count={3} active />);
    expect(screen.getByText('3').className).toContain('bg-card');
    expect(screen.getByText('3').className).not.toContain('bg-muted');
    rerender(<CountBadge count={3} />);
    expect(screen.getByText('3').className).toContain('bg-muted');
  });
});
