import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TagRow } from './TagRow';
import type { TagOverviewItem } from '@/services/api';

const tag: TagOverviewItem = {
  id: 4,
  title: '水着',
  categoryId: 1,
  adult: false,
  iconPath: null,
  contentCount: 12,
  thumbnails: Array.from({ length: 3 }, (_, i) => ({
    contentId: i + 1,
    contentTypeId: 'manga',
    thumbnailUrl: `/api/media/${i + 1}/thumbnail`,
    maturityRatingId: null
  }))
};

describe('TagRow', () => {
  it('64px のタグ画像・名前・カテゴリと作品数・代表サムネを出す', () => {
    const { container } = render(
      <TagRow tag={tag} categoryName='ジャンル' onClick={vi.fn()} onThumbnailClick={vi.fn()} />
    );
    expect(screen.getByText('水着')).toBeInTheDocument();
    expect(screen.getByText(/ジャンル\s*12 作品/)).toBeInTheDocument();
    expect(screen.getByTestId('tag-image').className).toContain('size-16');
    expect(container.querySelectorAll('img')).toHaveLength(3);
  });

  it('adult のタグだけ名前の横に R18 を出す', () => {
    const { rerender } = render(
      <TagRow tag={tag} categoryName='ジャンル' onClick={vi.fn()} onThumbnailClick={vi.fn()} />
    );
    expect(screen.queryByText('R18')).not.toBeInTheDocument();
    rerender(
      <TagRow
        tag={{ ...tag, adult: true }}
        categoryName='ジャンル'
        onClick={vi.fn()}
        onThumbnailClick={vi.fn()}
      />
    );
    expect(screen.getByText('R18')).toBeInTheDocument();
  });

  it('行クリックで onClick、サムネクリックで onThumbnailClick（行の onClick は呼ばない）', async () => {
    const onClick = vi.fn();
    const onThumbnailClick = vi.fn();
    const { container } = render(
      <TagRow
        tag={tag}
        categoryName='ジャンル'
        onClick={onClick}
        onThumbnailClick={onThumbnailClick}
      />
    );
    await userEvent.click(screen.getByText('水着'));
    expect(onClick).toHaveBeenCalledTimes(1);
    const img = container.querySelector('img')!;
    await userEvent.click(img.closest('button')!);
    expect(onThumbnailClick).toHaveBeenCalledWith(1);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
