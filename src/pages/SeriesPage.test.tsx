import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useEffect } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SeriesPage from './SeriesPage';
import { api } from '../services/api';
import type { SeriesOverviewItem } from '../services/api';
import { resetFavoritesStoreForTest } from '../utils/favoritesStore';

vi.mock('../services/api');

vi.mock('../contexts/useMasterData', () => ({
  useMasterData: () => ({ maturityRatings: [] })
}));

const STUB_SNAPSHOT = {
  gap: { column: 0, row: 0 },
  item: { width: 100, height: 100 },
  scrollTop: 1234,
  viewport: { width: 800, height: 600 }
};

// VirtuosoGrid は jsdom で動作しないためモック（PublishersPage.test.tsx と同じ方針）
vi.mock('react-virtuoso', () => ({
  VirtuosoGrid: ({
    totalCount,
    itemContent,
    components,
    readyStateChanged,
    stateChanged
  }: {
    totalCount: number;
    itemContent: (index: number) => React.ReactNode;
    components?: {
      List?: React.ComponentType<React.HTMLAttributes<HTMLDivElement>>;
      Item?: React.ComponentType<React.HTMLAttributes<HTMLDivElement>>;
    };
    readyStateChanged?: (ready: boolean) => void;
    stateChanged?: (state: typeof STUB_SNAPSHOT) => void;
  }) => {
    const List = components?.List ?? 'div';
    const Item = components?.Item ?? 'div';
    useEffect(() => {
      if (totalCount > 0) {
        stateChanged?.(STUB_SNAPSHOT);
        readyStateChanged?.(true);
      }
    }, [totalCount, readyStateChanged, stateChanged]);
    return (
      <List>
        {Array.from({ length: totalCount }, (_, i) => (
          <Item key={i}>{itemContent(i)}</Item>
        ))}
      </List>
    );
  }
}));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useNavigationType: () => 'POP'
}));

const mockSeries: SeriesOverviewItem[] = [
  {
    id: 1,
    name: 'ワンピース',
    aliases: ['ONE PIECE'],
    contentCount: 32,
    thumbnails: [],
    imageUrl: null
  },
  { id: 2, name: 'ベルセルク', aliases: [], contentCount: 5, thumbnails: [], imageUrl: null }
];

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  resetFavoritesStoreForTest();
  vi.mocked(api.getSeriesOverview).mockResolvedValue(mockSeries);
  vi.mocked(api.getFavorites).mockResolvedValue({ creator: [], publisher: [], series: [] });
});

async function renderPage() {
  render(<SeriesPage />);
  await screen.findByText('ワンピース');
}

describe('SeriesPage', () => {
  it('isLoading=true のときスピナーが表示される', () => {
    vi.mocked(api.getSeriesOverview).mockImplementation(() => new Promise(() => {}));
    render(<SeriesPage />);
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('データ取得後にシリーズ一覧が表示される', async () => {
    await renderPage();
    expect(screen.getByText('ワンピース')).toBeInTheDocument();
    expect(screen.getByText('ベルセルク')).toBeInTheDocument();
  });

  it('検索欄で絞り込める', async () => {
    await renderPage();
    await userEvent.type(screen.getByPlaceholderText('タイトルで絞り込み'), 'ワン');
    expect(screen.getByText('ワンピース')).toBeInTheDocument();
    expect(screen.queryByText('ベルセルク')).not.toBeInTheDocument();
  });

  it('別名の語で絞り込める', async () => {
    await renderPage();
    await userEvent.type(screen.getByPlaceholderText('タイトルで絞り込み'), 'one piece');
    expect(screen.getByText('ワンピース')).toBeInTheDocument();
    expect(screen.queryByText('ベルセルク')).not.toBeInTheDocument();
  });

  it('カードをクリックすると /series/:id へ遷移する', async () => {
    await renderPage();
    await userEvent.click(await screen.findByRole('button', { name: /ワンピース/ }));
    expect(mockNavigate).toHaveBeenCalledWith('/series/1');
  });

  it('表示切替ボタンが無い（ギャラリーカード1種に統一）', async () => {
    await renderPage();
    expect(screen.queryByRole('button', { name: 'リスト表示' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'カード表示' })).not.toBeInTheDocument();
  });

  it('読み込み後に総数を出し、読み込み中は出さない', async () => {
    vi.mocked(api.getSeriesOverview).mockImplementationOnce(() => new Promise(() => {}));
    const loading = render(<SeriesPage />);
    expect(screen.queryByText('2件')).not.toBeInTheDocument();
    loading.unmount();
    await renderPage();
    expect(screen.getByText('2件')).toBeInTheDocument();
  });

  it('既定状態ではスクロール位置を grid-state:people:series:card に保存する', async () => {
    const { unmount } = render(<SeriesPage />);
    await screen.findByText('ワンピース');
    unmount();
    expect(sessionStorage.getItem('grid-state:people:series:card')).not.toBeNull();
  });
});
