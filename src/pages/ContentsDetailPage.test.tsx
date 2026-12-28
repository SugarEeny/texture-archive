import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

vi.mock('../hooks/useProcessingStatus', () => ({ useProcessingStatus: () => null }));

import ContentsDetailPage from './ContentsDetailPage';
import { ContentDetail } from '../types/ui';

const mockContent: ContentDetail = {
  id: 1,
  title: '星降る夜のシンフォニー',
  score: 80,
  releaseDate: '2024-06-15T00:00:00.000Z',
  releasedAt: null,
  path: '/data/contents/1/',
  label: null,
  externalId: null,
  url: null,
  thumbnailUrl: '/api/media/1/thumbnail',
  accessedAt: null,
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
  contentTypeId: 'video',
  contentTypeName: '動画',
  maturityRatingId: 'all',
  maturityRatingLabel: '全年齢',
  platformName: 'サンプルストアA',
  platformType: 'purchase',
  publisherName: 'テスト出版社',
  publisherId: null,
  seriesTitle: 'テストシリーズ',
  seriesId: null,
  volNumber: null,
  authorName: '',
  authorId: null,
  subscriptionPlanName: '',
  socialMediaAuthorName: null,
  socialMediaAuthorId: null,
  creatorList: [],
  tags: [],
  files: [],
  progress: [],
  bookmarks: [],
  priceRecords: [],
  childVariants: [],
  uploadState: null,
  parentContent: null,
  progressPercent: null,
  isCompleted: false,
  totalPages: 0,
  relatedSeries: [],
  relations: [],
  nextWork: null,
  variantGroup: []
};

vi.mock('../hooks/useContentDetail', () => ({
  useContentDetail: vi.fn()
}));

vi.mock('../hooks/useArchiveEntries', () => ({
  useArchiveEntries: vi.fn(() => ({ archiveEntriesMap: new Map(), isLoading: false }))
}));

import { useContentDetail } from '../hooks/useContentDetail';
const mockUseContentDetail = vi.mocked(useContentDetail);

function renderPage(id = '1') {
  return render(
    <MemoryRouter initialEntries={[`/contents/${id}`]}>
      <Routes>
        <Route path='/contents/:id' element={<ContentsDetailPage />} />
      </Routes>
    </MemoryRouter>
  );
}

/** 現在の URL を可視化して遷移を検証するための出口 */
function LocationProbe() {
  const location = useLocation();
  return <div data-testid='location'>{location.pathname + location.search}</div>;
}

function renderWithProbe(id: string) {
  return render(
    <MemoryRouter initialEntries={[`/contents/${id}`]}>
      <Routes>
        <Route path='/contents/:id' element={<ContentsDetailPage />} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ContentsDetailPage', () => {
  it('ローディング中にスピナーが表示される', () => {
    mockUseContentDetail.mockReturnValue({ content: null, isLoading: true, error: null });
    renderPage();
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('エラー時にエラーメッセージが表示される', () => {
    mockUseContentDetail.mockReturnValue({ content: null, isLoading: false, error: '取得失敗' });
    renderPage();
    expect(screen.getByText('取得失敗')).toBeInTheDocument();
  });

  it('コンテンツ取得成功時にタイトルが表示される', async () => {
    mockUseContentDetail.mockReturnValue({ content: mockContent, isLoading: false, error: null });
    renderPage();
    await waitFor(() => {
      expect(screen.getByText('星降る夜のシンフォニー')).toBeInTheDocument();
    });
  });

  it('URL パラメータの id が useContentDetail に渡される', () => {
    mockUseContentDetail.mockReturnValue({ content: null, isLoading: true, error: null });
    renderPage('42');
    expect(mockUseContentDetail).toHaveBeenCalledWith(42, 0);
  });

  it('バリアントの id で開いたら親の詳細へ飛ばす', () => {
    // バリアントの詳細ページは親への導線も編集ボタンも無い行き止まりになるため
    mockUseContentDetail.mockReturnValue({
      content: { ...mockContent, id: 5, parentContent: { id: 1, title: '親作品' } },
      isLoading: false,
      error: null
    });

    renderWithProbe('5');

    expect(screen.getByTestId('location')).toHaveTextContent('/contents/1?variant=5');
  });

  it('親作品はそのまま表示する', () => {
    mockUseContentDetail.mockReturnValue({ content: mockContent, isLoading: false, error: null });

    renderWithProbe('1');

    expect(screen.getByTestId('location')).toHaveTextContent('/contents/1');
    expect(screen.getByText('星降る夜のシンフォニー')).toBeInTheDocument();
  });

  // 2026-03-18 の e1bd0a28 でタブ（DetailTabs.tsx）を廃止し、「タブの裏に情報を隠さず
  // 1画面のスクロールで全部見せる」方針にした。ここはその方針を守るためのガードだった。
  // 2026-08-23 に方針を戻している: ファイル一覧が数百件になりうる作品で DOM が
  // 約29万要素になり、1画面に全部積む形が持たなくなったため（docs/design_system.md §7.7）。
  // 消さずに意図を反転させる — 次に触る人が「昔は無かったはず」と戻さないように
  it('タブ UI があり、既定は「情報」が開いている', async () => {
    mockUseContentDetail.mockReturnValue({ content: mockContent, isLoading: false, error: null });
    renderPage();
    await waitFor(() => {
      // 記事の専用タブは無い。バリアント・シリーズはこの fixture に無いのでタブごと出ない
      expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
        '情報',
        expect.stringContaining('ブックマーク'),
        expect.stringContaining('ファイル')
      ]);
    });
    expect(screen.getByRole('tab', { name: /情報/ })).toHaveAttribute('aria-selected', 'true');
  });
});
