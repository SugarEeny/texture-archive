import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TagDetailHeader } from './TagDetailHeader';

function setup(over: Partial<React.ComponentProps<typeof TagDetailHeader>> = {}) {
  return render(
    <MemoryRouter>
      <TagDetailHeader
        id={5}
        title='水着'
        iconPath='tags/5/icon-0123456789ab.png'
        categoryName='ジャンル'
        totalCount={12}
        parents={[]}
        aliases={[]}
        {...over}
      />
    </MemoryRouter>
  );
}

describe('TagDetailHeader', () => {
  it('adult のときだけ名前の横に R18 を出す', () => {
    const { unmount } = setup();
    expect(screen.queryByText('R18')).not.toBeInTheDocument();
    unmount();
    setup({ adult: true });
    expect(screen.getByText('R18')).toBeInTheDocument();
  });

  it('64px のタグ画像・名前・「カテゴリ名　作品 N件」を出す', () => {
    const { container } = setup();
    expect(screen.getByText('水着')).toBeInTheDocument();
    expect(screen.getByText(/ジャンル\s*作品 12件/)).toBeInTheDocument();
    expect(screen.getByTestId('tag-image').className).toContain('size-16');
    expect(container.querySelector('img')?.getAttribute('src')).toBe(
      '/api/media/tags/5/icon?v=icon-0123456789ab.png'
    );
  });

  it('カテゴリ無しは「未分類」', () => {
    setup({ categoryName: null });
    expect(screen.getByText(/未分類\s*作品 12件/)).toBeInTheDocument();
  });

  it('親タグは /tags/:pid へのリンクチップ。無ければ出さない', () => {
    const { unmount } = setup({
      parents: [
        { id: 2, title: 'ファッション' },
        { id: 3, title: '夏' }
      ]
    });
    expect(screen.getByRole('link', { name: 'ファッション' })).toHaveAttribute('href', '/tags/2');
    expect(screen.getByRole('link', { name: '夏' })).toHaveAttribute('href', '/tags/3');
    unmount();
    setup();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('別名は「別名: a、b」の 1 行。無ければ出さない', () => {
    const { unmount } = setup({ aliases: ['スイムウェア', 'swimsuit'] });
    expect(screen.getByText('別名: スイムウェア、swimsuit')).toBeInTheDocument();
    unmount();
    setup();
    expect(screen.queryByText(/別名/)).toBeNull();
  });
});
