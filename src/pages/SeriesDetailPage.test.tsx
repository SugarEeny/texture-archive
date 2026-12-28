import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import SeriesDetailPage from './SeriesDetailPage';
import { usePeopleProfile } from '../hooks/usePeopleProfile';
import { useInfiniteContents } from '../hooks/useInfiniteContents';
import type { SeriesProfile } from '../services/api';
import { resetCatalogWorksLayoutStoreForTest } from '../utils/catalogWorksLayoutStore';
import userEvent from '@testing-library/user-event';

vi.mock('../hooks/usePeopleProfile');
vi.mock('../hooks/useInfiniteContents');

// sortOptions（並べ替えの選択肢）は module スコープの定数なので、渡された prop を
// キャプチャして直接検算する（AddContentShell.test.tsx の capturedPreviewProps と同じ作法）
let capturedSortOptions: { value: string; label: string }[] = [];
vi.mock('../components/people/PeopleWorksSection', () => ({
  PeopleWorksSection: ({
    products,
    sortOptions,
    layout,
    onLayoutChange
  }: {
    products: { id: number }[];
    sortOptions?: { value: string; label: string }[];
    layout?: string;
    onLayoutChange?: (next: 'card' | 'gallery') => void;
  }) => {
    capturedSortOptions = sortOptions ?? [];
    return (
      <div data-testid='works-section-stub' data-count={products.length} data-layout={layout}>
        <button type='button' onClick={() => onLayoutChange?.('gallery')}>
          ギャラリーへ
        </button>
      </div>
    );
  }
}));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  return { ...actual, useNavigate: () => mockNavigate };
});

const mockProfile: SeriesProfile = {
  id: 5,
  name: 'ワンピース',
  totalCount: 10,
  imageUrl: null,
  finishedCount: 0,
  credits: []
};

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path='/series/:id' element={<SeriesDetailPage />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  resetCatalogWorksLayoutStoreForTest();
  capturedSortOptions = [];
  vi.mocked(usePeopleProfile).mockReturnValue({
    profile: mockProfile,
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

describe('SeriesDetailPage', () => {
  it('isLoading=true のときスピナーを表示する', () => {
    vi.mocked(usePeopleProfile).mockReturnValue({
      profile: null,
      isLoading: true,
      notFound: false
    });
    renderAt('/series/5');
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('notFound のとき「見つかりません」を表示する', () => {
    vi.mocked(usePeopleProfile).mockReturnValue({
      profile: null,
      isLoading: false,
      notFound: true
    });
    renderAt('/series/999');
    expect(screen.getByText(/見つかりません/)).toBeInTheDocument();
  });

  it('プロフィール取得後にヘッダーと作品一覧を表示する', () => {
    renderAt('/series/5');
    expect(screen.getByText('ワンピース')).toBeInTheDocument();
    expect(screen.getByTestId('works-section-stub')).toHaveAttribute('data-count', '1');
  });

  it('見出しはシリーズ用（「シリーズ」ラベルと全N巻）を出す', () => {
    renderAt('/series/5');
    expect(screen.getByRole('heading', { name: 'ワンピース' })).toBeInTheDocument();
    expect(screen.getByText('シリーズ')).toBeInTheDocument();
    expect(screen.getByText('全10巻')).toBeInTheDocument();
  });

  it('作品一覧の表示形式は詳細ページ共通の設定を使い、切り替えると保存される', async () => {
    renderAt('/series/5');
    expect(screen.getByTestId('works-section-stub')).toHaveAttribute('data-layout', 'card');
    await userEvent.click(screen.getByRole('button', { name: 'ギャラリーへ' }));
    expect(screen.getByTestId('works-section-stub')).toHaveAttribute('data-layout', 'gallery');
    expect(localStorage.getItem('ta:catalog:worksLayout')).toBe('gallery');
  });

  it('URL の id を数値化して usePeopleProfile へ渡す', () => {
    renderAt('/series/5');
    expect(usePeopleProfile).toHaveBeenCalledWith('series', 5);
  });

  it('useInfiniteContents に seriesId を渡す', () => {
    renderAt('/series/5');
    expect(useInfiniteContents).toHaveBeenCalledWith(
      20,
      '',
      expect.objectContaining({ seriesId: 5 })
    );
  });

  it('並び替え未指定のときは巻数昇順を既定として渡す（巻数不明は releaseDate で安定化）', () => {
    renderAt('/series/5');
    expect(useInfiniteContents).toHaveBeenCalledWith(
      20,
      '',
      expect.objectContaining({
        sortState: [
          { field: 'volNumber', order: 'asc' },
          { field: 'releaseDate', order: 'asc' }
        ]
      })
    );
  });

  // 「発売」表記は購入ページ以外に不自然（承認済みで「リリース」へ変更）
  it('並べ替え選択肢の日付軸は「リリースが新しい順」と出す（「発売」ではない）', () => {
    renderAt('/series/5');
    const releaseOption = capturedSortOptions.find((o) => o.value === 'releaseDate:desc');
    expect(releaseOption?.label).toBe('リリースが新しい順');
    expect(capturedSortOptions.some((o) => o.label.includes('発売'))).toBe(false);
  });
});
