import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect } from 'vitest';
import { DEFAULT_BOX_STYLE } from '../../../types/dashboard';
import type { LinkWidget as LinkWidgetConfig, LinkWidgetItem } from '../../../types/dashboard';
import { LinkWidget } from './LinkWidget';

function item(overrides: Partial<LinkWidgetItem> = {}): LinkWidgetItem {
  return { id: 'i1', icon: 'star', label: 'お気に入り', href: '/contents?fav=1', ...overrides };
}

function makeWidget(items: LinkWidgetItem[]): LinkWidgetConfig {
  return {
    id: 'w1',
    type: 'link',
    layout: { x: 0, y: 0, w: 6, h: 3 },
    style: DEFAULT_BOX_STYLE,
    items
  };
}

function renderWidget(items: LinkWidgetItem[], isEditing = false) {
  return render(
    <MemoryRouter initialEntries={['/dashboards/d1']}>
      <LinkWidget widget={makeWidget(items)} isEditing={isEditing} />
    </MemoryRouter>
  );
}

describe('LinkWidget: 項目', () => {
  it('項目をアプリ内リンクとして並べる', () => {
    renderWidget([
      item(),
      item({ id: 'i2', icon: 'bookmark', label: '積読', href: '/contents?list=3' })
    ]);

    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(2);
    expect(screen.getByRole('link', { name: /お気に入り/ })).toHaveAttribute(
      'href',
      '/contents?fav=1'
    );
    expect(screen.getByRole('link', { name: /積読/ })).toHaveAttribute('href', '/contents?list=3');
  });

  it('項目ごとにプリセットのアイコンを出す', () => {
    const { container } = renderWidget([item({ icon: 'star' })]);

    // lucide はアイコンごとに `lucide-<キー>` クラスを付ける
    expect(container.querySelector('.lucide-star')).toBeInTheDocument();
  });

  it('未知のアイコンキーでも落ちず、既定アイコンへ倒す', () => {
    const { container } = renderWidget([item({ icon: 'no-such-icon' })]);

    expect(screen.getByRole('link', { name: /お気に入り/ })).toBeInTheDocument();
    // 既定は list-filter（viewIcons の DEFAULT_VIEW_ICON）
    expect(container.querySelector('.lucide-list-filter')).toBeInTheDocument();
  });

  it('箱の幅で列数が変わるよう @container で並べる（画面幅では決めない）', () => {
    renderWidget([item()]);

    const root = screen.getByTestId('link-widget');
    expect(root).toHaveClass('@container');
    expect(root.querySelector('.grid')?.className).toMatch(/@\[\d+px\]:grid-cols-/);
  });
});

describe('LinkWidget: 0件のとき', () => {
  it('編集中は追加を促す案内を出す', () => {
    renderWidget([], true);

    expect(screen.getByText('リンクを追加してください')).toBeInTheDocument();
  });

  it('閲覧中は何も出さない', () => {
    const { container } = renderWidget([], false);

    expect(screen.queryByText('リンクを追加してください')).not.toBeInTheDocument();
    expect(container).toBeEmptyDOMElement();
  });
});
