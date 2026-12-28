import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import PublisherDetailPage from './PublisherDetailPage';
import { usePeopleProfile } from '../hooks/usePeopleProfile';
import { useInfiniteContents } from '../hooks/useInfiniteContents';
import { resetCatalogWorksLayoutStoreForTest } from '../utils/catalogWorksLayoutStore';
import type { PublisherProfile } from '../services/api';

vi.mock('../hooks/usePeopleProfile');
vi.mock('../hooks/useInfiniteContents');

vi.mock('../components/people/PeopleWorksSection', () => ({
  PeopleWorksSection: ({
    products,
    layout,
    onLayoutChange,
    toolbarStart
  }: {
    products: { id: number }[];
    layout?: string;
    onLayoutChange?: (next: 'card' | 'gallery') => void;
    toolbarStart?: React.ReactNode;
  }) => (
    <div data-testid='works-section-stub' data-count={products.length} data-layout={layout}>
      {toolbarStart}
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

const mockProfile: PublisherProfile = {
  id: 5,
  name: 'サンプル出版A',
  iconPath: null,
  totalCount: 10,
  aliases: [],
  links: [
    {
      id: 7,
      url: 'https://example.org/publishers/5',
      label: null,
      sortOrder: 0,
      platform: { id: 2, name: 'サンプルストアA', iconPath: null },
      resolvedBy: 'domain'
    }
  ]
};

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path='/publishers/:id' element={<PublisherDetailPage />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  resetCatalogWorksLayoutStoreForTest();
  vi.mocked(usePeopleProfile).mockReturnValue({
    // モックの型は最後のオーバーロード（series）に固定されるため、他種別の profile は never で通す
    profile: mockProfile as never,
    isLoading: false,
    notFound: false
  });
  vi.mocked(useInfiniteContents).mockReturnValue({
    products: [{ id: 1 }] as never,
    isLoading: false,
    hasMore: false,
    totalCount: 1,
    loadMore: vi.fn(),
    refetch: vi.fn(),
    cacheKey: 'key'
  });
});

describe('PublisherDetailPage', () => {
  it('isLoading=true のときスピナーを表示する', () => {
    vi.mocked(usePeopleProfile).mockReturnValue({
      profile: null,
      isLoading: true,
      notFound: false
    });
    renderAt('/publishers/5');
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('notFound のとき「見つかりません」を表示する', () => {
    vi.mocked(usePeopleProfile).mockReturnValue({
      profile: null,
      isLoading: false,
      notFound: true
    });
    renderAt('/publishers/999');
    expect(screen.getByText(/見つかりません/)).toBeInTheDocument();
  });

  it('プロフィール取得後にヘッダーと作品一覧を表示する', () => {
    renderAt('/publishers/5');
    expect(screen.getByText('サンプル出版A')).toBeInTheDocument();
    expect(screen.getByTestId('works-section-stub')).toHaveAttribute('data-count', '1');
  });

  it('プロフィールの外部リンクをヘッダーに表示する', () => {
    renderAt('/publishers/5');
    expect(screen.getByRole('link', { name: 'サンプルストアA' })).toHaveAttribute(
      'href',
      'https://example.org/publishers/5'
    );
  });

  it('URL の id を数値化して usePeopleProfile へ渡す', () => {
    renderAt('/publishers/5');
    expect(usePeopleProfile).toHaveBeenCalledWith('publisher', 5);
  });

  // CreatorDetailPage と同型（左右ガターはページルートが一括で持つ）
  it('ルート要素に一覧ページと同じ左右ガターが付く', () => {
    const { container } = renderAt('/publishers/5');
    const className = container.firstElementChild?.className ?? '';
    expect(className).toContain('pl-[max(0px,1rem_-_env(safe-area-inset-left))]');
    expect(className).toContain('pr-[max(0px,1rem_-_env(safe-area-inset-right))]');
    expect(className).toContain('sm:pl-[max(0px,2rem_-_env(safe-area-inset-left))]');
    expect(className).toContain('sm:pr-[max(0px,2rem_-_env(safe-area-inset-right))]');
  });

  it('useInfiniteContents に publisherId を渡す', () => {
    renderAt('/publishers/5');
    expect(useInfiniteContents).toHaveBeenCalledWith(
      20,
      '',
      expect.objectContaining({ publisherId: 5 })
    );
  });

  it('作品一覧の表示形式は詳細ページ共通の設定を使い、切り替えると保存される', async () => {
    renderAt('/publishers/5');
    expect(screen.getByTestId('works-section-stub')).toHaveAttribute('data-layout', 'card');
    await userEvent.click(screen.getByRole('button', { name: 'ギャラリーへ' }));
    expect(screen.getByTestId('works-section-stub')).toHaveAttribute('data-layout', 'gallery');
    expect(localStorage.getItem('ta:catalog:worksLayout')).toBe('gallery');
  });
});
