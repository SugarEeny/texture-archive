import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route, createMemoryRouter, RouterProvider } from 'react-router-dom';
import { ContentsReadPage } from './ContentsReadPage';
import { MockAudioProviders, createMockAudioQueueValue } from '../test-utils/mockAudioQueue';
import type { ContentDetail } from '../types/ui';
import { DEFAULT_DOCUMENT_VIEWER_SETTINGS } from '../utils/document/viewerSettings';
import { resetViewerSettingsCacheForTest } from '../utils/viewerSettingsCache';

// jsdom の localStorage はメソッドが不完全なため完全な実装を注入する
const makeLocalStorageMock = () => {
  let store: Record<string, string> = {};
  return {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
    clear: () => {
      store = {};
    },
    get length() {
      return Object.keys(store).length;
    },
    key: (i: number) => Object.keys(store)[i] ?? null
  };
};
vi.stubGlobal('localStorage', makeLocalStorageMock());

// 文章ビューアー（useDocumentSource）の本文ダウンロードを止めるため直接モックする
const apiFetchMock = vi.hoisted(() => vi.fn());
vi.mock('../services/apiFetch', () => ({ apiFetch: apiFetchMock }));

vi.mock('../services/api', () => ({
  api: {
    // マイリスト（useContentLists がマウント時に取得する）
    getContentLists: vi.fn().mockResolvedValue({ lists: [], items: [] }),
    getContent: vi.fn(),
    getContentPageUrl: vi.fn((id: number, n: number) => `/api/contents/${id}/page/${n}`),
    getViewerSettings: vi.fn(),
    putProgress: vi.fn().mockResolvedValue(undefined),
    getContentPageMetas: vi.fn().mockResolvedValue({ metas: [] }),
    getContentComicInfo: vi.fn().mockResolvedValue({ comicInfo: null, reason: 'not-found' }),
    getMomentAnnotations: vi.fn().mockResolvedValue([]),
    getPageAnnotations: vi.fn().mockResolvedValue([]),
    getPageAttributes: vi.fn().mockResolvedValue({ attributes: [] }),
    getDiffGroups: vi.fn().mockResolvedValue({
      rootContentId: 1,
      status: 'none',
      version: null,
      computedAt: null,
      edited: false,
      memberContentIds: [],
      groups: []
    }),
    // 閲覧統計（usePageViewSession がマウント時に開始する）
    startViewSession: vi.fn().mockResolvedValue(1),
    beatViewSession: vi.fn().mockResolvedValue(undefined)
  },
  registerPageVersion: vi.fn()
}));

import { api } from '../services/api';

const mockManga: ContentDetail = {
  id: 1,
  title: 'テスト漫画',
  contentTypeId: 'manga',
  contentTypeName: '漫画',
  score: null,
  releaseDate: null,
  releasedAt: null,
  path: null,
  label: null,
  externalId: null,
  url: null,
  thumbnailUrl: null,
  accessedAt: null,
  createdAt: '2024-01-01',
  updatedAt: '2024-01-01',
  maturityRatingId: 'all-ages',
  maturityRatingLabel: '全年齢',
  platformName: '',
  platformType: 'purchase',
  publisherName: '',
  publisherId: null,
  seriesTitle: '',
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
  totalPages: 5,
  relatedSeries: [],
  relations: [],
  nextWork: null,
  variantGroup: []
};

const mangaSurface = {
  direction: 'rtl' as const,
  layout: 'spread' as const,
  imageGap: 0,
  pageMode: 'paged' as const
};
const singleSurface = {
  direction: 'ltr' as const,
  layout: 'single' as const,
  imageGap: 0,
  pageMode: 'paged' as const
};
const textSurface = { ...DEFAULT_DOCUMENT_VIEWER_SETTINGS };
// pc/sp 同一値にして surface 解決に依存しないフィクスチャとする
const mockSettings = {
  manga: { pc: mangaSurface, sp: mangaSurface },
  cg: { pc: singleSurface, sp: singleSurface },
  image: { pc: singleSurface, sp: singleSurface },
  text: { pc: textSurface, sp: textSurface },
  imageCommon: { interpolation: 'auto' as const, interpolationRules: [], fitUpscale: false }
};

describe('ContentsReadPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetViewerSettingsCacheForTest();
    vi.mocked(api.getContent).mockResolvedValue(mockManga);
    vi.mocked(api.getViewerSettings).mockResolvedValue(mockSettings);
  });

  it('コンテンツをロードして 1 ページ目の画像が表示される', async () => {
    render(
      <MemoryRouter initialEntries={['/contents/1/view']}>
        <Routes>
          <Route path='/contents/:id/view' element={<ContentsReadPage />} />
        </Routes>
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByAltText('ページ 1')).toBeInTheDocument();
    });
  });

  it('ビューアーのモーダルを開いても履歴は 1 段だけ積まれる（外側のフックと二重にしない）', async () => {
    window.history.pushState({}, '');
    render(
      <MemoryRouter initialEntries={['/contents/1/view']}>
        <Routes>
          <Route path='/contents/:id/view' element={<ContentsReadPage />} />
        </Routes>
      </MemoryRouter>
    );
    await screen.findByAltText('ページ 1');

    fireEvent.click(screen.getByTitle('設定'));

    await screen.findByRole('dialog');
    expect((window.history.state as { __modalDepth?: number } | null)?.__modalDepth).toBe(1);
  });

  describe('handleClose', () => {
    const viewerRoutes = [
      { path: '/contents/:id/view', element: <ContentsReadPage /> },
      { path: '/contents/:id', element: <div data-testid='detail' /> }
    ];

    it('idx === 0 のとき ESC で詳細ページへ push 遷移し、ビューアーが履歴に残る', async () => {
      const router = createMemoryRouter(viewerRoutes, { initialEntries: ['/contents/1/view'] });
      render(<RouterProvider router={router} />);

      await waitFor(() => expect(screen.getByAltText('ページ 1')).toBeInTheDocument());

      fireEvent.keyDown(document, { key: 'Escape' });
      await waitFor(() => expect(screen.getByTestId('detail')).toBeInTheDocument());

      // push 遷移なので戻るとビューアーに戻れる
      await act(async () => {
        router.navigate(-1);
      });
      await waitFor(() => expect(screen.getByAltText('ページ 1')).toBeInTheDocument());
    });

    it('idx > 0 のとき ESC で navigate(-1) が呼ばれ詳細ページに戻る', async () => {
      const savedState = window.history.state;
      window.history.pushState({ idx: 1 }, '');

      const router = createMemoryRouter(viewerRoutes, {
        initialEntries: ['/contents/1', '/contents/1/view'],
        initialIndex: 1
      });
      render(<RouterProvider router={router} />);

      await waitFor(() => expect(screen.getByAltText('ページ 1')).toBeInTheDocument());

      fireEvent.keyDown(document, { key: 'Escape' });
      await waitFor(() => expect(screen.getByTestId('detail')).toBeInTheDocument());

      window.history.replaceState(savedState, '');
    });

    afterEach(() => {
      vi.clearAllMocks();
    });
  });

  it('ビューア mount 中は viewport meta が user-scalable=no に切り替わる', async () => {
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'viewport');
    meta.setAttribute('content', 'width=device-width, initial-scale=1.0');
    document.head.appendChild(meta);

    const { unmount } = render(
      <MemoryRouter initialEntries={['/contents/1/view']}>
        <Routes>
          <Route path='/contents/:id/view' element={<ContentsReadPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByAltText('ページ 1')).toBeInTheDocument());
    expect(meta.getAttribute('content')).toContain('user-scalable=no');

    unmount();
    expect(meta.getAttribute('content')).toBe('width=device-width, initial-scale=1.0');

    document.head.removeChild(meta);
  });

  it('ビューア非対応 contentType はエラーメッセージと閉じるボタンを表示する', async () => {
    // video/audio は専用ビューアーへ分岐するため、いずれでもない type を使う
    vi.mocked(api.getContent).mockResolvedValue({ ...mockManga, contentTypeId: 'game' });
    render(
      <MemoryRouter initialEntries={['/contents/1/view']}>
        <Routes>
          <Route path='/contents/:id/view' element={<ContentsReadPage />} />
        </Routes>
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText(/ビューアー非対応/)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: '閉じる' })).toBeInTheDocument();
  });

  it('コンテンツ取得に失敗したときエラーと閉じるボタンを表示し、閉じるとコンテンツ一覧へ戻る', async () => {
    // 取得できなかった詳細ページへ送り返しても二次エラーになるため一覧がフォールバック先
    vi.mocked(api.getContent).mockRejectedValue(new Error('見つかりません'));
    const router = createMemoryRouter(
      [
        { path: '/contents/:id/view', element: <ContentsReadPage /> },
        { path: '/contents', element: <div data-testid='list' /> }
      ],
      { initialEntries: ['/contents/1/view'] }
    );
    render(<RouterProvider router={router} />);

    await waitFor(() => expect(screen.getByText('エラー: 見つかりません')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
    await waitFor(() => expect(screen.getByTestId('list')).toBeInTheDocument());
  });

  it.each(['audio', 'voice'])('%s タイプは音楽ビューアーへ分岐する', async (typeId) => {
    vi.mocked(api.getContent).mockResolvedValue({
      ...mockManga,
      contentTypeId: typeId,
      totalPages: 0,
      files: [{ fileIndex: 0, fileName: '01.mp3', length: 180000, fileSize: null }]
    });
    render(
      <MemoryRouter initialEntries={['/contents/1/view']}>
        <MockAudioProviders>
          <Routes>
            <Route path='/contents/:id/view' element={<ContentsReadPage />} />
          </Routes>
        </MockAudioProviders>
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '再生' })).toBeInTheDocument();
    });
    expect(screen.queryByText(/ビューアー非対応/)).not.toBeInTheDocument();
  });

  it('文章タイプはビューアー設定の取得完了を待たずに DocumentViewerBody が描画される', async () => {
    vi.mocked(api.getContent).mockResolvedValue({
      ...mockManga,
      contentTypeId: 'novel',
      totalPages: 0,
      files: [{ fileIndex: 0, fileName: 'novel.txt', length: null, fileSize: 100 }]
    });
    // GET /settings/viewer と本文取得を未解決のまま固定する（設定待ちで描画が止まらないこと）
    vi.mocked(api.getViewerSettings).mockReturnValue(new Promise<never>(() => {}));
    apiFetchMock.mockReturnValue(new Promise(() => {}));
    render(
      <MemoryRouter initialEntries={['/contents/1/view']}>
        <Routes>
          <Route path='/contents/:id/view' element={<ContentsReadPage />} />
        </Routes>
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getByText('本文を読み込み中...')).toBeInTheDocument());
  });

  it('記事は設定の取得を待たず ArticleViewerBody で本文を描く', async () => {
    vi.mocked(api.getContent).mockResolvedValue({
      ...mockManga,
      contentTypeId: 'article',
      totalPages: 0,
      files: [{ fileIndex: 0, fileName: 'article.md', length: null, fileSize: 10 }]
    });
    vi.mocked(api.getViewerSettings).mockReturnValue(new Promise<never>(() => {}));
    apiFetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      text: () => Promise.resolve('記事本文')
    });
    render(
      <MemoryRouter initialEntries={['/contents/1/view']}>
        <Routes>
          <Route path='/contents/:id/view' element={<ContentsReadPage />} />
        </Routes>
      </MemoryRouter>
    );
    expect(await screen.findByTestId('article-viewer')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('記事本文')).toBeInTheDocument());
  });

  it('サムネイルモーダルが開いているとき ArrowRight でページが進まない', async () => {
    render(
      <MemoryRouter initialEntries={['/contents/1/view']}>
        <Routes>
          <Route path='/contents/:id/view' element={<ContentsReadPage />} />
        </Routes>
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getByAltText('ページ 1')).toBeInTheDocument());
    // ページメタ取得後にファイル名チップが表示される
    await waitFor(() => expect(screen.getByTitle('ギャラリーを開く')).toBeInTheDocument());

    // ギャラリーモーダルを開く
    fireEvent.click(screen.getByTitle('ギャラリーを開く'));
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'ギャラリー' })).toBeInTheDocument()
    );

    // モーダル open 中に ArrowRight を押す
    fireEvent.keyDown(document, { key: 'ArrowRight' });

    // ページが進んでいないこと（ページ 1 のままであること）
    expect(screen.queryByAltText('ページ 2')).not.toBeInTheDocument();
    expect(screen.getByAltText('ページ 1')).toBeInTheDocument();
  });
});

describe('ContentsReadPage totalPages=0 ガード', () => {
  beforeEach(() => {
    resetViewerSettingsCacheForTest();
    // totalPages=0 の content を返すよう mock
    vi.mocked(api.getContent).mockResolvedValue({ ...mockManga, totalPages: 0 });
    vi.mocked(api.getViewerSettings).mockResolvedValue(mockSettings);
  });

  it('totalPages=0 のとき ViewerBody を mount せず「表示できるページがありません」を表示する', async () => {
    render(
      <MemoryRouter initialEntries={['/contents/1/view']}>
        <Routes>
          <Route path='/contents/:id/view' element={<ContentsReadPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() =>
      expect(screen.getByText('表示できるページがありません')).toBeInTheDocument()
    );
    // ViewerBody が mount されていないこと（img が存在しない）
    expect(screen.queryByAltText('ページ 1')).not.toBeInTheDocument();
    // ビューアー上部バーが無い画面なので、ここに閉じる導線が必要
    expect(screen.getByRole('button', { name: '閉じる' })).toBeInTheDocument();
  });
});

describe('ContentsReadPage 実体を借りている作品', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetViewerSettingsCacheForTest();
  });

  it('貸し元のビューアーへ置き換え遷移する', async () => {
    // 借り手はファイルを持たないので、ここで開こうとしても読むものが無い。
    // 読書位置やしおりも貸し元側に一本化される
    vi.mocked(api.getContent).mockResolvedValue({
      ...mockManga,
      id: 7,
      fileSource: { id: 42, title: '〇〇（DLsite版）' }
    } as ContentDetail);

    const router = createMemoryRouter(
      [
        { path: '/contents/:id/view', element: <ContentsReadPage /> },
        { path: '/contents/42/view', element: <div>貸し元のビューアー</div> }
      ],
      { initialEntries: ['/contents/7/view'] }
    );
    render(<RouterProvider router={router} />);

    await waitFor(() => {
      expect(screen.getByText('貸し元のビューアー')).toBeInTheDocument();
    });
    // replace 遷移なので、戻るで借り手のビューアーに戻らない
    expect(router.state.location.pathname).toBe('/contents/42/view');
  });

  it('貸し元が無ければ普通に開く', async () => {
    vi.mocked(api.getContent).mockResolvedValue({
      ...mockManga,
      fileSource: null
    } as ContentDetail);
    render(
      <MemoryRouter initialEntries={['/contents/1/view']}>
        <Routes>
          <Route path='/contents/:id/view' element={<ContentsReadPage />} />
        </Routes>
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByAltText('ページ 1')).toBeInTheDocument();
    });
  });
});

/**
 * 回帰: 音楽ビューアーから別作品のビューアーへ戻ると、キューが先頭のトラックへ飛んでいた。
 * `/contents/:id/view` は 1 つのページで受けるため、URL（:id と ?file）が変わった 1 レンダーの間に
 * 前の作品の content が残ると、音声オーケストレータの effect が「古い作品 + ?file 無し」で
 * `playContent(..., { fileIndex: 0 })` を呼んでしまう（子の effect は親の loading 更新より先に走る）。
 */
describe('ContentsReadPage 別作品への遷移', () => {
  const audio7: ContentDetail = {
    ...mockManga,
    id: 7,
    title: '朝のテーマ集',
    contentTypeId: 'audio',
    contentTypeName: '音声',
    totalPages: 0,
    files: [
      { fileIndex: 0, fileName: '01.mp3', length: 222000, fileSize: null },
      { fileIndex: 1, fileName: '02.mp3', length: 245000, fileSize: null },
      { fileIndex: 2, fileName: '03.mp3', length: 178000, fileSize: null }
    ]
  };
  const manga8: ContentDetail = { ...mockManga, id: 8 };

  beforeEach(() => {
    vi.clearAllMocks();
    resetViewerSettingsCacheForTest();
    vi.mocked(api.getContent).mockImplementation((id) =>
      Promise.resolve(id === 7 ? audio7 : manga8)
    );
    vi.mocked(api.getViewerSettings).mockResolvedValue(mockSettings);
  });

  it('音楽ビューアーから画像ビューアーへ戻っても、前の作品の先頭トラックへ飛ばない', async () => {
    const queue = createMockAudioQueueValue();
    const router = createMemoryRouter(
      [{ path: '/contents/:id/view', element: <ContentsReadPage /> }],
      {
        initialEntries: ['/contents/7/view?file=2']
      }
    );
    render(
      <MockAudioProviders queue={queue}>
        <RouterProvider router={router} />
      </MockAudioProviders>
    );
    await waitFor(() =>
      expect(queue.playContent).toHaveBeenCalledWith(
        expect.arrayContaining([expect.objectContaining({ contentId: 7 })]),
        expect.objectContaining({ fileIndex: 2 })
      )
    );

    await act(async () => {
      await router.navigate('/contents/8/view');
    });
    await waitFor(() => expect(screen.getByAltText('ページ 1')).toBeInTheDocument());

    // 作品 7 のトラック 0 へのジャンプが 1 件も無いこと
    const jumpedToHead = vi
      .mocked(queue.playContent)
      .mock.calls.some(
        ([items, opts]) => items[0]?.contentId === 7 && (opts?.fileIndex ?? 0) === 0
      );
    expect(jumpedToHead).toBe(false);
  });
});

describe('同じ種類のビューアーのまま作品が変わるとき', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetViewerSettingsCacheForTest();
    vi.mocked(api.getViewerSettings).mockResolvedValue(mockSettings);
  });

  it('前の作品の開いたモーダルやページ位置を引き継がない', async () => {
    vi.mocked(api.getContent).mockImplementation(async (id) => ({ ...mockManga, id }));
    const router = createMemoryRouter(
      [{ path: '/contents/:id/view', element: <ContentsReadPage /> }],
      { initialEntries: ['/contents/1/view?page=3'] }
    );
    render(<RouterProvider router={router} />);
    await screen.findByAltText('ページ 3');
    fireEvent.click(screen.getByTitle('設定'));
    await screen.findByRole('dialog');

    await act(async () => {
      await router.navigate('/contents/2/view');
    });

    await screen.findByAltText('ページ 1');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByAltText('ページ 3')).not.toBeInTheDocument();
  });
});
