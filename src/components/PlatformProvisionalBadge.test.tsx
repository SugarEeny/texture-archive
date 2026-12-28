import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PlatformProvisionalBadge } from './PlatformProvisionalBadge';

describe('PlatformProvisionalBadge', () => {
  it('「仮登録」を warning の枠で出す（面は塗らない）', () => {
    render(<PlatformProvisionalBadge />);
    const el = screen.getByText('仮登録');
    expect(el).toHaveClass('border-warning', 'text-warning');
    expect(el.className).not.toMatch(/bg-warning/);
  });
});
