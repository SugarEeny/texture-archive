import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TagCard } from './TagCard';
import type { TagOverviewItem } from '@/services/api';

const tag: TagOverviewItem = {
  id: 4,
  title: '水着',
  categoryId: 1,
  adult: false,
  iconPath: 'tags/4/icon-0123456789ab.png',
  contentCount: 12,
  thumbnails: []
};

describe('TagCard', () => {
  it('正方形のタグ画像・名前・「カテゴリ名　N 作品」を出す', () => {
    render(<TagCard tag={tag} categoryName='ジャンル' onClick={vi.fn()} />);
    expect(screen.getByText('水着')).toBeInTheDocument();
    expect(screen.getByText(/ジャンル\s*12 作品/)).toBeInTheDocument();
    const box = screen.getByTestId('tag-image');
    expect(box.className).toContain('aspect-square');
    expect(box.querySelector('img')?.getAttribute('src')).toBe(
      '/api/media/tags/4/icon?v=icon-0123456789ab.png'
    );
  });

  it('adult のタグだけ名前の横に R18 を出す', () => {
    const { rerender } = render(<TagCard tag={tag} categoryName='ジャンル' onClick={vi.fn()} />);
    expect(screen.queryByText('R18')).not.toBeInTheDocument();
    rerender(<TagCard tag={{ ...tag, adult: true }} categoryName='ジャンル' onClick={vi.fn()} />);
    expect(screen.getByText('R18')).toBeInTheDocument();
  });

  it('画像なしはプレースホルダー。カテゴリが無ければ「未分類」', () => {
    render(
      <TagCard
        tag={{ ...tag, iconPath: null, categoryId: null }}
        categoryName={null}
        onClick={vi.fn()}
      />
    );
    expect(screen.getByTestId('tag-image-placeholder')).toBeInTheDocument();
    expect(screen.getByText(/未分類\s*12 作品/)).toBeInTheDocument();
  });

  it('クリックと Enter / Space で onClick', async () => {
    const onClick = vi.fn();
    render(<TagCard tag={tag} categoryName='ジャンル' onClick={onClick} />);
    const card = screen.getByRole('button');
    await userEvent.click(card);
    card.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    expect(onClick).toHaveBeenCalledTimes(3);
  });
});
