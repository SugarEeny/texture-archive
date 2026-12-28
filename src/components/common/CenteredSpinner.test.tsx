import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CenteredSpinner } from './CenteredSpinner';

describe('CenteredSpinner', () => {
  it('読み上げでは「読み込み中」と伝え、親の高さいっぱいの中央に置く', () => {
    render(<CenteredSpinner />);
    const status = screen.getByRole('status', { name: '読み込み中' });
    expect(status.className).toContain('h-full');
    expect(status.className).toContain('items-center');
    expect(status.className).toContain('justify-center');
  });

  it('絵の側は読み上げない（外側の status が「読み込み中」と伝えるため）', () => {
    const { container } = render(<CenteredSpinner />);
    const spinner = container.querySelector('[data-slot="brand-spinner"]');
    expect(spinner).toHaveAttribute('aria-hidden', 'true');
  });
});
