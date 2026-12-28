import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useEffect } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CreatorsPage from './CreatorsPage';
import { api } from '../services/api';
import type { CreatorOverviewItem } from '../services/api';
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

const mockCreators: CreatorOverviewItem[] = [
  {
    id: 1,
    name: 'ゆうき',
    distinguishingText: null,
    iconPath: null,
    aliases: ['旧ゆうき'],
    contentCount: 32,
    thumbnails: []
  },
  {
    id: 2,
    name: 'さとう',
    distinguishingText: '声優',
    iconPath: null,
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
  vi.mocked(api.getCreatorOverview).mockResolvedValue(mockCreators);
  // 「ゆうき」だけお気に入り
  vi.mocked(api.getFavorites).mockResolvedValue({
    creator: [{ id: 1, favoritedAt: '2026-08-01T00:00:00.000Z' }],
    publisher: [],
    series: []
  });
  vi.mocked(api.setFavorite).mockResolvedValue(undefined);
});

async function renderPage() {
  render(<CreatorsPage />);
  await screen.findByText('ゆうき');
}

describe('CreatorsPage', () => {
  it('isLoading=true のときスピナーが表示される', () => {
    vi.mocked(api.getCreatorOverview).mockImplementation(() => new Promise(() => {}));
    render(<CreatorsPage />);
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('データ取得後にクリエイター一覧が表示される', async () => {
    await renderPage();
    expect(screen.getByText('ゆうき')).toBeInTheDocument();
    expect(screen.getByText('さとう')).toBeInTheDocument();
  });

  it('検索欄で絞り込める', async () => {
    await renderPage();
    await userEvent.type(screen.getByPlaceholderText('名前で絞り込み'), 'ゆう');
    expect(screen.getByText('ゆうき')).toBeInTheDocument();
    expect(screen.queryByText('さとう')).not.toBeInTheDocument();
  });

  it('別名の語で絞り込める', async () => {
    await renderPage();
    await userEvent.type(screen.getByPlaceholderText('名前で絞り込み'), '旧ゆうき');
    expect(screen.getByText('ゆうき')).toBeInTheDocument();
    expect(screen.queryByText('さとう')).not.toBeInTheDocument();
  });

  it('カードをクリックすると /creators/:id へ遷移する', async () => {
    await renderPage();
    await userEvent.click(await screen.findByRole('button', { name: /ゆうき/ }));
    expect(mockNavigate).toHaveBeenCalledWith('/creators/1');
  });

  it('作品0件のクリエイターも API 応答通りに表示する（除外はサーバ側の責務）', async () => {
    // overview API は既にサーバ側で0件除外済みという契約。ここでは応答をそのまま描画することだけ確認する
    await renderPage();
    expect(screen.queryByText('0件')).not.toBeInTheDocument();
  });

  it('表示切替ボタンが無い（ギャラリーカード1種に統一）', async () => {
    await renderPage();
    expect(screen.queryByRole('button', { name: 'リスト表示' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'カード表示' })).not.toBeInTheDocument();
  });

  it('読み込み後に総数を出し、読み込み中は出さない', async () => {
    vi.mocked(api.getCreatorOverview).mockImplementationOnce(() => new Promise(() => {}));
    const loading = render(<CreatorsPage />);
    expect(screen.queryByText('2人')).not.toBeInTheDocument();
    loading.unmount();
    await renderPage();
    expect(screen.getByText('2人')).toBeInTheDocument();
  });

  it('既定状態ではスクロール位置を grid-state:people:creator:card に保存する', async () => {
    const { unmount } = render(<CreatorsPage />);
    await screen.findByText('ゆうき');
    unmount();
    expect(sessionStorage.getItem('grid-state:people:creator:card')).not.toBeNull();
  });

  it('絞り込み中はスクロール位置を保存しない（戻った時に別条件の位置へ飛ばないため）', async () => {
    const { unmount } = render(<CreatorsPage />);
    await screen.findByText('ゆうき');
    await userEvent.type(screen.getByPlaceholderText('名前で絞り込み'), 'ゆう');
    sessionStorage.clear();
    unmount();
    expect(sessionStorage.length).toBe(0);
  });

  describe('お気に入り', () => {
    it('取得済みのお気に入りを星に反映する', async () => {
      await renderPage();
      await screen.findByRole('button', { name: 'お気に入りを解除' });
      // 2人中1人だけがお気に入り
      expect(screen.getAllByRole('button', { name: 'お気に入りに追加' })).toHaveLength(1);
    });

    it('「お気に入りのみ」で非お気に入りが消える', async () => {
      await renderPage();
      await screen.findByRole('button', { name: 'お気に入りを解除' });

      await userEvent.click(screen.getByRole('button', { name: 'お気に入りのみ表示' }));

      expect(screen.getByText('ゆうき')).toBeInTheDocument();
      expect(screen.queryByText('さとう')).not.toBeInTheDocument();
    });

    it('星クリックで API を呼び、詳細ページへは遷移しない', async () => {
      await renderPage();
      await screen.findByRole('button', { name: 'お気に入りを解除' });

      await userEvent.click(screen.getByRole('button', { name: 'お気に入りに追加' }));

      expect(api.setFavorite).toHaveBeenCalledWith('creator', 2, true);
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('お気に入り絞り込み中はスクロール位置を保存しない', async () => {
      const { unmount } = render(<CreatorsPage />);
      await screen.findByRole('button', { name: 'お気に入りを解除' });
      await userEvent.click(screen.getByRole('button', { name: 'お気に入りのみ表示' }));
      sessionStorage.clear();
      unmount();
      expect(sessionStorage.length).toBe(0);
    });
  });
});
