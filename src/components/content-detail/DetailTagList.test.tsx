import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DetailTagList } from './DetailTagList';
import { Tag } from '../../types/ui';

type TagWithCategory = Tag & { category: string | null };

// チップを押すと /tags/:id へ遷移する（DetailCreatorList と同じ作法）
const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate
}));

beforeEach(() => {
  mockNavigate.mockClear();
});

describe('DetailTagList', () => {
  it('タグがバッジとして表示される', () => {
    const tags: TagWithCategory[] = [
      { id: 1, name: 'SF', primaryParentTitle: null, category: 'ジャンル' },
      { id: 2, name: 'ドラマ', primaryParentTitle: null, category: 'ジャンル' }
    ];
    render(<DetailTagList tags={tags} />);
    expect(screen.getByText('SF')).toBeInTheDocument();
    expect(screen.getByText('ドラマ')).toBeInTheDocument();
  });

  it('複数のタグがすべて並べて表示される', () => {
    const tags: TagWithCategory[] = [
      { id: 1, name: 'SF', primaryParentTitle: null, category: 'ジャンル' },
      { id: 2, name: '未分類タグ', primaryParentTitle: null, category: null },
      { id: 3, name: 'アクション', primaryParentTitle: null, category: 'ジャンル' }
    ];
    render(<DetailTagList tags={tags} />);
    expect(screen.getByText('SF')).toBeInTheDocument();
    expect(screen.getByText('未分類タグ')).toBeInTheDocument();
    expect(screen.getByText('アクション')).toBeInTheDocument();
    expect(screen.queryByText('ジャンル')).not.toBeInTheDocument();
    expect(screen.queryByText('その他')).not.toBeInTheDocument();
  });

  it('タグが空の場合にセクションが非表示', () => {
    const { container } = render(<DetailTagList tags={[]} />);
    expect(container.innerHTML).toBe('');
  });

  // 30個並ぶ作品と3個の作品が同じ見出しで始まるので、折り返した先まで追わずに規模が分かる
  it('見出しに件数を添える', () => {
    render(
      <DetailTagList
        tags={[
          { id: 1, name: 'SF', category: null, primaryParentTitle: null },
          { id: 2, name: '長編', category: null, primaryParentTitle: null }
        ]}
      />
    );
    expect(screen.getByText('2件')).toBeInTheDocument();
  });

  describe('タグ画像と遷移', () => {
    const tags: TagWithCategory[] = [
      {
        id: 7,
        name: '水着',
        primaryParentTitle: null,
        category: null,
        iconPath: 'tags/7/icon-0123456789ab.png'
      },
      { id: 8, name: '夏', primaryParentTitle: null, category: null }
    ];

    it('画像のあるタグだけ左端に 16px の画像を出す', () => {
      const { container } = render(<DetailTagList tags={tags} />);
      const withImage = screen.getByRole('button', { name: '水着' });
      const img = withImage.querySelector('img');
      expect(img?.getAttribute('src')).toBe('/api/media/tags/7/icon?v=icon-0123456789ab.png');
      expect(withImage.querySelector('[data-testid=tag-image]')?.className).toContain('size-4');
      expect(screen.getByRole('button', { name: '夏' }).querySelector('img')).toBeNull();
      expect(container.querySelectorAll('img')).toHaveLength(1);
    });

    it('チップの高さ（h-5.5）と色（muted 面）は変えない', () => {
      render(<DetailTagList tags={tags} />);
      const chips = screen.getAllByTestId('tag');
      for (const chip of chips) {
        expect(chip.className).toContain('h-5.5');
        expect(chip.className).toContain('bg-muted');
      }
    });

    it('押すと /tags/:id へ遷移する（画像の有無に関係なく）', async () => {
      render(<DetailTagList tags={tags} />);
      await userEvent.click(screen.getByRole('button', { name: '水着' }));
      expect(mockNavigate).toHaveBeenLastCalledWith('/tags/7');
      await userEvent.click(screen.getByRole('button', { name: '夏' }));
      expect(mockNavigate).toHaveBeenLastCalledWith('/tags/8');
    });

    it('キーボード（Tab → Enter）でも遷移できる', async () => {
      render(<DetailTagList tags={tags} />);
      await userEvent.tab();
      await userEvent.keyboard('{Enter}');
      expect(mockNavigate).toHaveBeenCalledWith('/tags/7');
    });
  });
});
