import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SuggestionSeriesSection } from './SuggestionSeriesSection';

describe('SuggestionSeriesSection', () => {
  it('候補が空なら何も表示しない', () => {
    const { container } = render(<SuggestionSeriesSection series={[]} onSeriesClick={vi.fn()} />);
    expect(container.firstChild).toBeNull();
  });

  it('クリックで onSeriesClick にその候補を渡す', async () => {
    const onSeriesClick = vi.fn();
    const item = { id: 1, name: '星の庭' };
    render(<SuggestionSeriesSection series={[item]} onSeriesClick={onSeriesClick} />);
    await userEvent.click(screen.getByText('星の庭'));
    expect(onSeriesClick).toHaveBeenCalledWith(item);
  });

  it('matchedAlias があれば「（旧: ○○）」と補足し、無い行には出さない', () => {
    render(
      <SuggestionSeriesSection
        series={[
          { id: 1, name: '星の庭', matchedAlias: '星の庭 〜はじまり〜' },
          { id: 2, name: '月の庭' }
        ]}
        onSeriesClick={vi.fn()}
      />
    );
    expect(screen.getByText('（旧: 星の庭 〜はじまり〜）')).toBeInTheDocument();
    expect(screen.getAllByText(/（旧:/)).toHaveLength(1);
  });
});
