import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import TagDetailPage from './TagDetailPage';
import { useTagProfile } from '../hooks/useTagProfile';
import { useInfiniteContents } from '../hooks/useInfiniteContents';
import type { TagProfile } from '../services/api';
import { resetCatalogWorksLayoutStoreForTest } from '../utils/catalogWorksLayoutStore';

vi.mock('../hooks/useTagProfile');
vi.mock('../hooks/useInfiniteContents');
vi.mock('../contexts/useTagData', () => ({
  useTagData: () => ({ tagCategories: [{ id: 1, name: 'ジャンル' }] })
}));

// 作品一覧の中身は PeopleWorksSection.test が担当。ここは渡された一覧結果だけを見る
vi.mock('../components/people/PeopleWorksSection', () => ({
  PeopleWorksSection: ({
    products,
    layout,
    onLayoutChange
  }: {
    products: { id: number }[];
    layout?: string;
    onLayoutChange?: (next: 'card' | 'gallery') => void;
  }) => (
    <div data-testid='works-section-stub' data-count={products.length} data-layout={layout}>
      <button type='button' onClick={() => onLayoutChange?.('gallery')}>
        ギャラリーへ
      </button>
    </div>
  )
}));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  return { ...actual, useNavigate: () => mockNavigate };
});

const profile: TagProfile = {
  id: 5,
  title: '水着',
  categoryId: 1,
  adult: false,
  iconPath: null,
  totalCount: 3,
  parents: [{ id: 2, title: 'ファッション' }],
  aliases: ['swimsuit']
};

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path='/tags/:id' element={<TagDetailPage />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  resetCatalogWorksLayoutStoreForTest();
  vi.mocked(useTagProfile).mockReturnValue({
    profile,
    isLoading: false,
    notFound: false,
    redirect: null
  });
  vi.mocked(useInfiniteContents).mockReturnValue({
    products: [{ id: 1 }, { id: 2 }] as never,
    isLoading: false,
    hasMore: false,
    totalCount: 2,
    loadMore: vi.fn(),
    refetch: vi.fn(),
    cacheKey: 'key'
  });
});

describe('TagDetailPage', () => {
  it('読み込み中はスピナー', () => {
    vi.mocked(useTagProfile).mockReturnValue({
      profile: null,
      isLoading: true,
      notFound: false,
      redirect: null
    });
    renderAt('/tags/5');
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('見つからなければ「タグが見つかりません」と一覧への戻りを出す', async () => {
    vi.mocked(useTagProfile).mockReturnValue({
      profile: null,
      isLoading: false,
      notFound: true,
      redirect: null
    });
    renderAt('/tags/999');
    expect(screen.getByText('タグが見つかりません')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'タグ一覧へ戻る' }));
    expect(mockNavigate).toHaveBeenCalledWith('/tags');
  });

  it('ヘッダー（名前・カテゴリ・親・別名）と作品一覧を出す', () => {
    renderAt('/tags/5');
    expect(screen.getByText('水着')).toBeInTheDocument();
    expect(screen.getByText(/ジャンル\s*作品 3件/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ファッション' })).toHaveAttribute('href', '/tags/2');
    expect(screen.getByText('別名: swimsuit')).toBeInTheDocument();
    expect(screen.getByTestId('works-section-stub')).toHaveAttribute('data-count', '2');
  });

  it('作品一覧の表示形式は詳細ページ共通の設定を使い、切り替えると保存される', async () => {
    renderAt('/tags/5');
    expect(screen.getByTestId('works-section-stub')).toHaveAttribute('data-layout', 'card');
    await userEvent.click(screen.getByRole('button', { name: 'ギャラリーへ' }));
    expect(screen.getByTestId('works-section-stub')).toHaveAttribute('data-layout', 'gallery');
    expect(localStorage.getItem('ta:catalog:worksLayout')).toBe('gallery');
  });

  it('URL の id を数値化して useTagProfile へ渡す', () => {
    renderAt('/tags/5');
    expect(useTagProfile).toHaveBeenCalledWith(5);
  });

  it('useInfiniteContents に filterState.includeTags:[id] を渡す', () => {
    renderAt('/tags/5');
    expect(useInfiniteContents).toHaveBeenCalledWith(
      20,
      '',
      expect.objectContaining({ filterState: expect.objectContaining({ includeTags: [5] }) })
    );
  });

  it('ルート要素に一覧ページと同じ左右ガターが付く', () => {
    const { container } = renderAt('/tags/5');
    expect(container.firstElementChild?.className ?? '').toContain(
      'pl-[max(0px,1rem_-_env(safe-area-inset-left))]'
    );
  });

  // 統合・分割で消えたタグの古い URL（ブックマーク等）を引き継ぎ先へ辿れるようにする
  describe('統合・分割で消えたタグ', () => {
    /** 900 は消えたタグ。それ以外の id では通常のプロフィールを返す（転送先で再び転送しないため） */
    function mockRedirect(to: { id: number; title: string }[]) {
      vi.mocked(useTagProfile).mockImplementation((id: number) =>
        id === 900
          ? {
              profile: null,
              isLoading: false,
              notFound: true,
              redirect: { fromTitle: '佐藤太郎(制服)', to }
            }
          : { profile, isLoading: false, notFound: false, redirect: null }
      );
    }

    it('引き継ぎ先が 1 つなら、そのタグのページへ移り「統合された旧タグ」から来たことを一言出す', async () => {
      mockRedirect([{ id: 5, title: '水着' }]);
      renderAt('/tags/900');
      expect(await screen.findByText('水着')).toBeInTheDocument();
      expect(useTagProfile).toHaveBeenLastCalledWith(5);
      expect(
        screen.getByText('統合された旧タグ「佐藤太郎(制服)」から移動しました')
      ).toBeInTheDocument();
    });

    it('引き継ぎ先が複数（分割）なら移らず、分割先へのリンクを並べる', () => {
      mockRedirect([
        { id: 2, title: '佐藤太郎' },
        { id: 3, title: '制服' }
      ]);
      renderAt('/tags/900');
      expect(screen.getByText('「佐藤太郎(制服)」は次のタグに分割されました')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: '佐藤太郎' })).toHaveAttribute('href', '/tags/2');
      expect(screen.getByRole('link', { name: '制服' })).toHaveAttribute('href', '/tags/3');
      expect(screen.queryByText('タグが見つかりません')).not.toBeInTheDocument();
    });

    it('転送で来たのでなければ一言は出さない', () => {
      renderAt('/tags/5');
      expect(screen.queryByText(/から移動しました/)).not.toBeInTheDocument();
    });
  });
});
