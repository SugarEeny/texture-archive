import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ViewerListTabSkeleton } from './ViewerListTabSkeleton';

describe('ViewerListTabSkeleton', () => {
  it('正方形のセルを複数並べ、支援技術からは隠す', () => {
    render(<ViewerListTabSkeleton />);
    const root = screen.getByTestId('viewer-list-tab-skeleton');
    expect(root).toHaveAttribute('aria-hidden', 'true');
    expect(root.children.length).toBeGreaterThanOrEqual(6);
    expect(root.firstElementChild).toHaveClass('aspect-square', 'bg-muted');
  });
});
