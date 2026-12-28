import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CollectedListCaption } from './CollectedListCaption';
import {
  EMPTY_COLLECTED_FILTERS,
  type CollectedListFilters
} from '../../hooks/inbox/useCollectedList';

function setup(over: Partial<CollectedListFilters> = {}, loading = false, total = 1234) {
  render(
    <CollectedListCaption
      filters={{ ...EMPTY_COLLECTED_FILTERS, ...over }}
      total={total}
      allCount={2600}
      loading={loading}
    />
  );
}

describe('CollectedListCaption', () => {
  it('「total / 母集団 件」を桁区切りで出す', () => {
    setup();
    expect(screen.getByText('1,234')).toBeInTheDocument();
    expect(screen.getByText(/\/ 2,600 件/)).toBeInTheDocument();
  });

  it('既定の未紐付けもチップに出し、プラットフォームが続く', () => {
    setup({ platform: 'サイトA' });
    expect(screen.getByText('未紐付け')).toBeInTheDocument();
    expect(screen.getByText('サイトA')).toBeInTheDocument();
  });

  it('状態が all ならチップは出さない', () => {
    setup({ status: 'all' });
    expect(screen.queryByText('未紐付け')).not.toBeInTheDocument();
    expect(screen.queryByText('すべて')).not.toBeInTheDocument();
  });

  it('右端に並び順の短い名前', () => {
    setup({ sort: 'title_asc' });
    expect(screen.getByText('題名順')).toBeInTheDocument();
  });

  it('読み込み中は件数だけ隠し、チップと並び順は出したまま', () => {
    setup({}, true);
    expect(screen.getByText('1,234').parentElement).toHaveClass('invisible');
    expect(screen.getByText('未紐付け')).toBeVisible();
    expect(screen.getByText('新しい順')).toBeVisible();
  });
});
