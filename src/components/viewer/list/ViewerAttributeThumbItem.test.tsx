import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerAttributeThumbItem } from './ViewerAttributeThumbItem';
import type { PageAttributeBadge } from '../../../utils/pageAttributeBadges';

vi.mock('../../../services/api', () => ({
  api: {
    getContentPageUrl: (id: number, n: number, q: string) => `/api/contents/${id}/page/${n}?q=${q}`
  }
}));

function badge(over: Partial<PageAttributeBadge> = {}): PageAttributeBadge {
  return { source: 'db', typeLabel: null, spread: null, hasChapter: false, ...over };
}

describe('ViewerAttributeThumbItem', () => {
  it('ページ番号を表示する', () => {
    render(
      <ViewerAttributeThumbItem
        page={5}
        contentId={1}
        selected={false}
        thumbFit='cover'
        onToggle={vi.fn()}
      />
    );
    expect(screen.getByText('5')).toBeInTheDocument();
  });

  it('クリックで onToggle(page) が呼ばれる', async () => {
    const onToggle = vi.fn();
    const user = userEvent.setup();
    render(
      <ViewerAttributeThumbItem
        page={5}
        contentId={1}
        selected={false}
        thumbFit='cover'
        onToggle={onToggle}
      />
    );
    await user.click(screen.getByRole('button'));
    expect(onToggle).toHaveBeenCalledWith(5);
  });

  it('selected のとき aria-pressed=true になり選択マーカーが出る', () => {
    render(
      <ViewerAttributeThumbItem
        page={5}
        contentId={1}
        selected
        thumbFit='cover'
        onToggle={vi.fn()}
      />
    );
    expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('attribute-selected-marker')).toBeInTheDocument();
  });

  it('未選択のとき aria-pressed=false でマーカーは出ない', () => {
    render(
      <ViewerAttributeThumbItem
        page={5}
        contentId={1}
        selected={false}
        thumbFit='cover'
        onToggle={vi.fn()}
      />
    );
    expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByTestId('attribute-selected-marker')).not.toBeInTheDocument();
  });

  it('バッジの typeLabel / spread / hasChapter が 3 種とも表示される', () => {
    render(
      <ViewerAttributeThumbItem
        page={5}
        contentId={1}
        selected={false}
        thumbFit='cover'
        onToggle={vi.fn()}
        badge={badge({ typeLabel: '表紙', spread: 'single', hasChapter: true })}
      />
    );
    expect(screen.getByText('表紙')).toBeInTheDocument();
    expect(screen.getByText('単独表示')).toBeInTheDocument();
    expect(screen.getByText('章題')).toBeInTheDocument();
  });

  it('spread=pair のとき「見開き可」と表示される', () => {
    render(
      <ViewerAttributeThumbItem
        page={5}
        contentId={1}
        selected={false}
        thumbFit='cover'
        onToggle={vi.fn()}
        badge={badge({ spread: 'pair' })}
      />
    );
    expect(screen.getByText('見開き可')).toBeInTheDocument();
  });

  it('cbz 由来のバッジは opacity-60 を持ち title が付く', () => {
    render(
      <ViewerAttributeThumbItem
        page={5}
        contentId={1}
        selected={false}
        thumbFit='cover'
        onToggle={vi.fn()}
        badge={badge({ source: 'cbz', typeLabel: '表紙' })}
      />
    );
    const label = screen.getByText('表紙');
    const wrapper = label.parentElement;
    expect(wrapper?.className).toContain('opacity-60');
    expect(wrapper).toHaveAttribute('title', 'cbz の ComicInfo 由来');
  });

  it('db 由来のバッジは opacity-60 も title も付かない', () => {
    render(
      <ViewerAttributeThumbItem
        page={5}
        contentId={1}
        selected={false}
        thumbFit='cover'
        onToggle={vi.fn()}
        badge={badge({ source: 'db', typeLabel: '表紙' })}
      />
    );
    const label = screen.getByText('表紙');
    const wrapper = label.parentElement;
    expect(wrapper?.className).not.toContain('opacity-60');
    expect(wrapper).not.toHaveAttribute('title');
  });

  it('button が data-page を持つ（スイープ選択の当たり判定）', () => {
    render(
      <ViewerAttributeThumbItem
        page={3}
        contentId={1}
        selected={false}
        thumbFit='cover'
        onToggle={vi.fn()}
      />
    );
    expect(screen.getByRole('button')).toHaveAttribute('data-page', '3');
  });

  it('badge 未指定なら小片のラッパごと描かれない', () => {
    render(
      <ViewerAttributeThumbItem
        page={5}
        contentId={1}
        selected={false}
        thumbFit='cover'
        onToggle={vi.fn()}
      />
    );
    expect(screen.queryByText('表紙')).not.toBeInTheDocument();
    expect(screen.queryByText('単独表示')).not.toBeInTheDocument();
    expect(screen.queryByText('見開き可')).not.toBeInTheDocument();
    expect(screen.queryByText('章題')).not.toBeInTheDocument();
  });
});
