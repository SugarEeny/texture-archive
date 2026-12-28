import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerDiffThumbItem } from './ViewerDiffThumbItem';

vi.mock('../../../services/api', () => ({
  api: {
    getContentPageUrl: (id: number, n: number, q: string) => `/api/contents/${id}/page/${n}?q=${q}`
  }
}));

describe('ViewerDiffThumbItem', () => {
  it('src が page.contentId で組まれる（家族横断で別 content になっても正しい id を使う）', () => {
    render(
      <ViewerDiffThumbItem
        page={{ contentId: 7, page: 5 }}
        isCurrent={false}
        selectable={false}
        selected={false}
        onActivate={vi.fn()}
      />
    );
    const img = screen.getByRole('img');
    expect(img).toHaveAttribute('src', '/api/contents/7/page/5?q=thumb');
  });

  it('isCurrent のとき ring-2 ring-primary が付く', () => {
    render(
      <ViewerDiffThumbItem
        page={{ contentId: 1, page: 5 }}
        isCurrent
        selectable={false}
        selected={false}
        onActivate={vi.fn()}
      />
    );
    expect(screen.getByRole('button').className).toContain('ring-2');
    expect(screen.getByRole('button').className).toContain('ring-primary');
  });

  it('選択中は面 bg-primary-soft + Check が出る', () => {
    render(
      <ViewerDiffThumbItem
        page={{ contentId: 1, page: 5 }}
        isCurrent={false}
        selectable
        selected
        onActivate={vi.fn()}
      />
    );
    expect(screen.getByRole('button').className).toContain('bg-primary-soft');
    expect(screen.getByTestId('diff-selected-marker')).toBeInTheDocument();
    expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  });

  it('selectable=false のときは aria-pressed を持たない', () => {
    render(
      <ViewerDiffThumbItem
        page={{ contentId: 1, page: 5 }}
        isCurrent={false}
        selectable={false}
        selected={false}
        onActivate={vi.fn()}
      />
    );
    expect(screen.getByRole('button')).not.toHaveAttribute('aria-pressed');
  });

  it('variantLabel が無ければ描かれない', () => {
    render(
      <ViewerDiffThumbItem
        page={{ contentId: 1, page: 5 }}
        isCurrent={false}
        selectable={false}
        selected={false}
        onActivate={vi.fn()}
      />
    );
    expect(screen.queryByText('variant1')).not.toBeInTheDocument();
  });

  it('variantLabel があれば表示される', () => {
    render(
      <ViewerDiffThumbItem
        page={{ contentId: 1, page: 5 }}
        isCurrent={false}
        selectable={false}
        selected={false}
        variantLabel='variant1'
        onActivate={vi.fn()}
      />
    );
    expect(screen.getByText('variant1')).toBeInTheDocument();
    expect(screen.getByRole('button')).toHaveAttribute('aria-label', 'variant1 の 5 ページ');
  });

  it('クリックで onActivate(page) が呼ばれる', async () => {
    const onActivate = vi.fn();
    const user = userEvent.setup();
    const page = { contentId: 3, page: 9 };
    render(
      <ViewerDiffThumbItem
        page={page}
        isCurrent={false}
        selectable={false}
        selected={false}
        onActivate={onActivate}
      />
    );
    await user.click(screen.getByRole('button'));
    expect(onActivate).toHaveBeenCalledWith(page);
  });

  it('data-diff-key を持つ', () => {
    render(
      <ViewerDiffThumbItem
        page={{ contentId: 3, page: 9 }}
        isCurrent={false}
        selectable={false}
        selected={false}
        onActivate={vi.fn()}
      />
    );
    expect(screen.getByRole('button')).toHaveAttribute('data-diff-key', '3:9');
  });
});
