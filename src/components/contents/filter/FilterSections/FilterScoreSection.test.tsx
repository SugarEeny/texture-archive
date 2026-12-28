import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { FilterScoreSection } from './FilterScoreSection';
import { defaultFilterState } from '../../../../types/ui';
import type { FilterState } from '../../../../types/ui';

const draftOf = (p: Partial<FilterState>): FilterState => ({ ...defaultFilterState, ...p });
const seg = (v: number) => screen.getByRole('button', { name: `スコア ${v}` });

describe('FilterScoreSection', () => {
  it('0〜5 の 6 つが group の中に並び、押すと値が onSelect に渡る', () => {
    const onSelect = vi.fn();
    render(<FilterScoreSection draft={draftOf({})} onSelect={onSelect} />);
    expect(screen.getByRole('group', { name: 'スコアの範囲' })).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(6);
    fireEvent.click(seg(4));
    expect(onSelect).toHaveBeenCalledWith(4);
  });

  it('両端は primary の塗り、間は primary-soft、範囲外は muted', () => {
    render(
      <FilterScoreSection draft={draftOf({ scoreMin: 1, scoreMax: 4 })} onSelect={() => {}} />
    );
    expect(seg(1).className).toMatch(/bg-primary .*text-primary-foreground/);
    expect(seg(4).className).toMatch(/bg-primary .*text-primary-foreground/);
    expect(seg(2).className).toContain('bg-primary-soft');
    expect(seg(0).className).toContain('bg-muted');
    expect(seg(0)).toHaveAttribute('aria-pressed', 'false');
    expect(seg(3)).toHaveAttribute('aria-pressed', 'true');
  });
});
