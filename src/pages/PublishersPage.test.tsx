import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useEffect } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PublishersPage from './PublishersPage';
import { api } from '../services/api';
import type { PublisherOverviewItem } from '../services/api';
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

// VirtuosoGrid は jsdom で動作しないためモック（PeopleCollection.test.tsx と同じ方針）。
// readyStateChanged / stateChanged はマウント後の useEffect で発火させ、
// isGridReady ゲートの解除とスナップショット通知を模倣する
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

const mockPublishers: PublisherOverviewItem[] = [
  {
    id: 1,
    name: 'サンプル出版A',
    iconPath: null,
    nameReading: 'サンプルシュッパンエー',
    aliases: ['旧サンプル社'],
    contentCount: 32,
    thumbnails: []
  },
  {
    id: 2,
    name: 'サンプル出版B',
    iconPath: null,
    nameReading: null,
    aliases: [],
    contentCount: 5,
    thumbnails: []
  }
];

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  resetFavoritesStoreForTest();
  vi.mocked(api.getPublisherOverview).mockResolvedValue(mockPublishers);
  vi.mocked(api.getFavorites).mockResolvedValue({ creator: [], publisher: [], series: [] });
});

async function renderPage() {
  render(<PublishersPage />);
  await screen.findByText('サンプル出版A');
}

describe('PublishersPage', () => {
  it('isLoading=true のときスピナーが表示される', () => {
    vi.mocked(api.getPublisherOverview).mockImplementation(() => new Promise(() => {}));
    render(<PublishersPage />);
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('データ取得後にパブリッシャー一覧が表示される', async () => {
    await renderPage();
    expect(screen.getByText('サンプル出版A')).toBeInTheDocument();
    expect(screen.getByText('サンプル出版B')).toBeInTheDocument();
  });

  it('検索欄で絞り込める', async () => {
    await renderPage();
    await userEvent.type(screen.getByPlaceholderText('名前で絞り込み'), '出版A');
    expect(screen.getByText('サンプル出版A')).toBeInTheDocument();
    expect(screen.queryByText('サンプル出版B')).not.toBeInTheDocument();
  });

  it('読みの語（かな区別なし）で絞り込める', async () => {
    await renderPage();
    await userEvent.type(screen.getByPlaceholderText('名前で絞り込み'), 'さんぷるしゅっぱんえー');
    expect(screen.getByText('サンプル出版A')).toBeInTheDocument();
    expect(screen.queryByText('サンプル出版B')).not.toBeInTheDocument();
  });

  it('別名の語で絞り込める', async () => {
    await renderPage();
    await userEvent.type(screen.getByPlaceholderText('名前で絞り込み'), '旧サンプル社');
    expect(screen.getByText('サンプル出版A')).toBeInTheDocument();
    expect(screen.queryByText('サンプル出版B')).not.toBeInTheDocument();
  });

  it('カードをクリックすると /publishers/:id へ遷移する', async () => {
    await renderPage();
    await userEvent.click(await screen.findByRole('button', { name: /サンプル出版A/ }));
    expect(mockNavigate).toHaveBeenCalledWith('/publishers/1');
  });

  it('表示切替ボタンが無い（ギャラリーカード1種に統一）', async () => {
    await renderPage();
    expect(screen.queryByRole('button', { name: 'リスト表示' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'カード表示' })).not.toBeInTheDocument();
  });

  it('読み込み後に総数を出し、読み込み中は出さない', async () => {
    vi.mocked(api.getPublisherOverview).mockImplementationOnce(() => new Promise(() => {}));
    const loading = render(<PublishersPage />);
    expect(screen.queryByText('2件')).not.toBeInTheDocument();
    loading.unmount();
    await renderPage();
    expect(screen.getByText('2件')).toBeInTheDocument();
  });

  it('既定状態ではスクロール位置を grid-state:people:publisher:card に保存する', async () => {
    const { unmount } = render(<PublishersPage />);
    await screen.findByText('サンプル出版A');
    unmount();
    expect(sessionStorage.getItem('grid-state:people:publisher:card')).not.toBeNull();
  });

  it('絞り込み中はスクロール位置を保存しない（戻った時に別条件の位置へ飛ばないため）', async () => {
    const { unmount } = render(<PublishersPage />);
    await screen.findByText('サンプル出版A');
    await userEvent.type(screen.getByPlaceholderText('名前で絞り込み'), '出版A');
    sessionStorage.clear();
    unmount();
    expect(sessionStorage.length).toBe(0);
  });
});
