import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerDiffUngroupedSection } from './ViewerDiffUngroupedSection';

vi.mock('../../../services/api', () => ({
  api: {
    getContentPageUrl: (id: number, n: number, q: string) => `/api/contents/${id}/page/${n}?q=${q}`
  }
}));

describe('ViewerDiffUngroupedSection', () => {
  it('既定で閉じており、子（サムネイル）を描かない', () => {
    render(
      <ViewerDiffUngroupedSection
        contentId={1}
        pages={[1, 2, 3]}
        currentPage={1}
        selection={null}
        onActivate={vi.fn()}
      />
    );
    expect(screen.getByText('この作品でグループに入っていないページ（3）')).toBeInTheDocument();
    // 開閉トグル自身（見出し）以外にボタンが無い = サムネイルは描かれていない
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('開くと枚数ぶんサムネイルが描かれる', async () => {
    const user = userEvent.setup();
    render(
      <ViewerDiffUngroupedSection
        contentId={1}
        pages={[1, 2, 3]}
        currentPage={1}
        selection={null}
        onActivate={vi.fn()}
      />
    );
    await user.click(screen.getByText('この作品でグループに入っていないページ（3）'));
    // 見出しトグル + サムネイル3枚
    expect(screen.getAllByRole('button')).toHaveLength(4);
  });

  it('0 件なら何も描かない', () => {
    render(
      <ViewerDiffUngroupedSection
        contentId={1}
        pages={[]}
        currentPage={1}
        selection={null}
        onActivate={vi.fn()}
      />
    );
    expect(screen.queryByText(/グループに入っていないページ/)).not.toBeInTheDocument();
  });

  it('サムネイルのクリックが onActivate へ {contentId, page} で届く', async () => {
    const onActivate = vi.fn();
    const user = userEvent.setup();
    render(
      <ViewerDiffUngroupedSection
        contentId={7}
        pages={[5]}
        currentPage={1}
        selection={null}
        onActivate={onActivate}
      />
    );
    await user.click(screen.getByText('この作品でグループに入っていないページ（1）'));
    await user.click(screen.getByRole('button', { name: '5 ページ' }));
    expect(onActivate).toHaveBeenCalledWith({ contentId: 7, page: 5 });
  });
});
