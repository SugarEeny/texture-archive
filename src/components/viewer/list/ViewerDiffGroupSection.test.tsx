import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerDiffGroupSection } from './ViewerDiffGroupSection';
import type { DiffGroupPageRef } from '../../../types/diffGroups';

vi.mock('../../../services/api', () => ({
  api: {
    getContentPageUrl: (id: number, n: number, q: string) => `/api/contents/${id}/page/${n}?q=${q}`
  }
}));

const PAGES: DiffGroupPageRef[] = [
  { contentId: 1, page: 3 },
  { contentId: 1, page: 4 },
  { contentId: 2, page: 3 }
];

const noVariantLabel = () => undefined;

describe('ViewerDiffGroupSection', () => {
  it('見出しに件数と範囲が出る', () => {
    render(
      <ViewerDiffGroupSection
        title='グループ 1'
        count={12}
        rangeLabel='p.3〜p.14'
        pages={PAGES}
        currentKey={null}
        selection={null}
        variantLabelFor={noVariantLabel}
        onActivate={vi.fn()}
      />
    );
    expect(screen.getByText('グループ 1')).toBeInTheDocument();
    expect(screen.getByText('12 枚')).toBeInTheDocument();
    expect(screen.getByText('p.3〜p.14')).toBeInTheDocument();
  });

  it('rangeLabel が null なら範囲は出ない', () => {
    render(
      <ViewerDiffGroupSection
        title='グループ外のページ'
        count={3}
        rangeLabel={null}
        pages={PAGES}
        currentKey={null}
        selection={null}
        variantLabelFor={noVariantLabel}
        onActivate={vi.fn()}
      />
    );
    expect(screen.getByText('3 枚')).toBeInTheDocument();
    // サムネイル自体は「p.N」を表示するため、見出しの範囲ラベル特有の「〜」の有無で判定する
    expect(screen.queryByText(/〜/)).not.toBeInTheDocument();
  });

  it('pages の枚数ぶんサムネイルが描かれる', () => {
    render(
      <ViewerDiffGroupSection
        title='グループ 1'
        count={3}
        rangeLabel={null}
        pages={PAGES}
        currentKey={null}
        selection={null}
        variantLabelFor={noVariantLabel}
        onActivate={vi.fn()}
      />
    );
    expect(screen.getAllByRole('button')).toHaveLength(3);
  });

  it('サムネイルのクリックが onActivate に届く', async () => {
    const onActivate = vi.fn();
    const user = userEvent.setup();
    render(
      <ViewerDiffGroupSection
        title='グループ 1'
        count={3}
        rangeLabel={null}
        pages={PAGES}
        currentKey={null}
        selection={null}
        variantLabelFor={noVariantLabel}
        onActivate={onActivate}
      />
    );
    await user.click(screen.getAllByRole('button')[0]);
    expect(onActivate).toHaveBeenCalledWith(PAGES[0]);
  });

  it('選択モードでは selection.isSelected の結果がサムネイルへ反映される', () => {
    const selection = {
      isSelected: (ref: DiffGroupPageRef) => ref.contentId === 1 && ref.page === 4
    };
    render(
      <ViewerDiffGroupSection
        title='グループ 1'
        count={3}
        rangeLabel={null}
        pages={PAGES}
        currentKey={null}
        selection={selection}
        variantLabelFor={noVariantLabel}
        onActivate={vi.fn()}
      />
    );
    const buttons = screen.getAllByRole('button');
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'false');
    expect(buttons[1]).toHaveAttribute('aria-pressed', 'true');
    expect(buttons[2]).toHaveAttribute('aria-pressed', 'false');
  });

  it('variantLabelFor が各サムネイルへ渡る', () => {
    render(
      <ViewerDiffGroupSection
        title='グループ 1'
        count={3}
        rangeLabel={null}
        pages={PAGES}
        currentKey={null}
        selection={null}
        variantLabelFor={(contentId) => (contentId === 2 ? 'variant1' : undefined)}
        onActivate={vi.fn()}
      />
    );
    expect(screen.getByText('variant1')).toBeInTheDocument();
  });
});
