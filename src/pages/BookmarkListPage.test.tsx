import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import {
  createMockBookmarkListDetail,
  createMockBookmarkListFile,
  createMockBookmarkListItem,
  createMockListContent
} from '../test-utils/mockBookmarkListDetail';

vi.mock('../services/api', () => ({
  api: {
    getBookmarkList: vi.fn(),
    getBookmarkLists: vi.fn(),
    removeBookmarkListItem: vi.fn(),
    reorderBookmarkListItems: vi.fn(),
    getContentPageUrl: (id: number, n: number) => `/api/contents/${id}/page/${n}`,
    getVideoFrameUrl: (id: number, f: number, ms: number) => `/frame/${id}/${f}/${ms}`
  }
}));

import { api } from '../services/api';
import { ApiError } from '../services/apiFetch';
import {
  enableServerEvents,
  resetServerEventsForTest,
  setEventSourceFactoryForTest
} from '../utils/serverEventsStore';
import { act } from '@testing-library/react';
import BookmarkListPage from './BookmarkListPage';
import { resetBookmarkListsStoreForTest } from '../utils/bookmarkListsStore';
import {
  getBookmarkListPlaybackSnapshot,
  resetBookmarkListPlaybackForTest
} from '../utils/bookmarkListPlaybackStore';

const mocked = api as unknown as Record<string, ReturnType<typeof vi.fn>>;

const detailOf = (id: number, name = 'リスト') =>
  createMockBookmarkListDetail({
    id,
    name,
    contents: [
      createMockListContent(1, 'manga', '漫画'),
      createMockListContent(2, 'audio', '曲集')
    ],
    files: [createMockBookmarkListFile({ contentId: 2, fileIndex: 0, durationMs: 90_000 })],
    items: [
      createMockBookmarkListItem({ bookmarkId: 10, contentId: 1, positionStart: 5, position: 0 }),
      createMockBookmarkListItem({
        bookmarkId: 11,
        contentId: 2,
        positionStart: 1000,
        positionEnd: 3000,
        position: 1
      }),
      createMockBookmarkListItem({ bookmarkId: 12, contentId: 1, positionStart: 9, position: 2 })
    ]
  });

function Where() {
  const loc = useLocation();
  return <p data-testid='where'>{loc.pathname + loc.search}</p>;
}

function renderPage(path = '/bookmark-lists/1') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Link to='/bookmark-lists/2'>別のリスト</Link>
      <Routes>
        <Route path='/bookmark-lists/:id' element={<BookmarkListPage />} />
        <Route path='/contents/:id/view' element={<Where />} />
        <Route path='/contents' element={<Where />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  resetBookmarkListsStoreForTest();
  resetBookmarkListPlaybackForTest();
  mocked.getBookmarkLists.mockResolvedValue([]);
  mocked.getBookmarkList.mockImplementation((id: number) => Promise.resolve(detailOf(id)));
  mocked.removeBookmarkListItem.mockResolvedValue({ itemCount: 2 });
  mocked.reorderBookmarkListItems.mockResolvedValue(undefined);
});

describe('BookmarkListPage', () => {
  it('見出しと行を描く', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: 'リスト' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText(/^3 件/)).toHaveTextContent('3 件 · 区間の合計 0:02.00');
  });

  // 再生ボタンと ▾ の無効化そのものは BookmarkListHeader.test.tsx が見る
  it('先頭から再生で全件の連続再生を始め、最初の項目のビューアーへ移る', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'リスト' });
    await userEvent.click(screen.getByRole('button', { name: /先頭から再生/ }));
    expect(screen.getByTestId('where')).toHaveTextContent('/contents/1/view?page=5');
    const s = getBookmarkListPlaybackSnapshot();
    expect(s?.filter).toBe('all');
    expect(s?.steps.map((x) => x.bookmarkId)).toEqual([10, 11, 12]);
  });

  it('絞り込み中は表示中の種類だけで連続再生する', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'リスト' });
    await userEvent.click(screen.getByRole('tab', { name: /音声/ }));
    await userEvent.click(screen.getByRole('button', { name: /表示中の 1 件を再生/ }));
    expect(getBookmarkListPlaybackSnapshot()?.steps.map((x) => x.bookmarkId)).toEqual([11]);
    expect(screen.getByTestId('where')).toHaveTextContent('/contents/2/view');
  });

  it('チップで絞り込むと行が減り、並べ替えの把手が無効になる', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'リスト' });
    await userEvent.click(screen.getByRole('tab', { name: /音声/ }));
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'ドラッグして並べ替え' })).toBeDisabled();
  });

  it('0 件の種類のチップは無効', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'リスト' });
    expect(screen.getByRole('tab', { name: /動画/ })).toBeDisabled();
  });

  it('行を選ぶと詳細に順番と操作が出て、移動でビューアーの位置へ遷移する', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'リスト' });
    await userEvent.click(screen.getByRole('button', { name: '漫画 p.5 を選ぶ' }));
    const pane = screen.getByTestId('bookmark-detail-pane');
    expect(within(pane).getByText('1 / 3')).toBeInTheDocument();
    await userEvent.click(within(pane).getByRole('button', { name: '移動' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/contents/1/view?page=5');
  });

  it('リストから外すと先に消え、API を呼ぶ', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'リスト' });
    await userEvent.click(screen.getByRole('button', { name: '漫画 p.5 を選ぶ' }));
    await userEvent.click(screen.getByRole('button', { name: 'リストから外す' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(mocked.removeBookmarkListItem).toHaveBeenCalledWith(1, 10);
  });

  it('空のリストは空状態を出し、作品を探すで一覧へ', async () => {
    mocked.getBookmarkList.mockResolvedValue(createMockBookmarkListDetail({ id: 1, name: '空' }));
    renderPage();
    expect(await screen.findByText('まだブックマークが入っていません')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '作品を探す' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/contents');
  });

  it('存在しない id は見つからない表示', async () => {
    mocked.getBookmarkList.mockRejectedValue(new Error('404'));
    renderPage('/bookmark-lists/99');
    expect(await screen.findByText('ブックマークリストが見つかりません')).toBeInTheDocument();
  });

  it(':id を変える遷移で絞り込みを引きずらず、新しい id を取得する', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'リスト' });
    await userEvent.click(screen.getByRole('tab', { name: /音声/ }));
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    await userEvent.click(screen.getByRole('link', { name: '別のリスト' }));
    await waitFor(() => expect(mocked.getBookmarkList).toHaveBeenCalledWith(2));
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(3));
    expect(screen.getByRole('tab', { name: /すべて/ })).toHaveAttribute('aria-selected', 'true');
  });

  describe('他人の共有リスト', () => {
    const shared = () =>
      createMockBookmarkListDetail({
        ...detailOf(1, 'mika の棚'),
        isOwner: false,
        ownerName: 'mika',
        hiddenCount: 3
      });

    it('閲覧専用で描く（タグ・注記・⋯ なし・把手なし）', async () => {
      mocked.getBookmarkList.mockResolvedValue(shared());
      renderPage();
      expect(await screen.findByRole('heading', { name: 'mika の棚' })).toBeInTheDocument();
      expect(screen.getByText('閲覧のみ')).toBeInTheDocument();
      expect(screen.getByText(/mika が共有/)).toBeInTheDocument();
      expect(screen.getByText(/年齢制限で 3 件を表示していません/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'その他' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'ドラッグして並べ替え' })).toBeNull();
      expect(screen.getByRole('button', { name: /先頭から再生/ })).toBeInTheDocument();
    });

    it('詳細に「リストから外す」が無く、移動は動く', async () => {
      mocked.getBookmarkList.mockResolvedValue(shared());
      renderPage();
      await screen.findByRole('heading', { name: 'mika の棚' });
      await userEvent.click(screen.getByRole('button', { name: '漫画 p.5 を選ぶ' }));
      const pane = screen.getByTestId('bookmark-detail-pane');
      expect(within(pane).queryByRole('button', { name: 'リストから外す' })).toBeNull();
      await userEvent.click(within(pane).getByRole('button', { name: '移動' }));
      expect(screen.getByTestId('where')).toHaveTextContent('/contents/1/view?page=5');
    });

    it('見える項目が 0 件なら案内なしの空状態', async () => {
      mocked.getBookmarkList.mockResolvedValue(
        createMockBookmarkListDetail({ id: 1, isOwner: false, ownerName: 'mika', hiddenCount: 3 })
      );
      renderPage();
      expect(await screen.findByText('表示できる項目がありません')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '作品を探す' })).toBeNull();
    });
  });
});

describe('BookmarkListPage: 他人のリストの共有終了', () => {
  let fire: () => void;
  beforeEach(() => {
    const ls: Array<(ev: Event) => void> = [];
    setEventSourceFactoryForTest(() => ({
      readyState: 0,
      close: vi.fn(),
      addEventListener: (t, l) => {
        if (t === 'bookmarkLists') ls.push(l);
      }
    }));
    fire = () => {
      const ev = new MessageEvent('bookmarkLists', { data: '{"origins":["other"]}' });
      act(() => ls.forEach((l) => l(ev)));
    };
    enableServerEvents();
  });
  afterEach(() => resetServerEventsForTest());

  it('合図のあと 404 なら離れず「共有が終わりました」を出す', async () => {
    mocked.getBookmarkList.mockResolvedValue({ ...detailOf(1), isOwner: false });
    renderPage();
    await screen.findByRole('heading', { name: 'リスト' });
    mocked.getBookmarkList.mockRejectedValue(new ApiError(404, 'x'));
    fire();
    expect(
      await screen.findByText('このブックマークリストは共有が終わりました')
    ).toBeInTheDocument();
    expect(screen.queryByTestId('where')).not.toBeInTheDocument();
  });

  it('最初から 404 なら従来の「見つかりません」', async () => {
    mocked.getBookmarkList.mockRejectedValue(new ApiError(404, 'x'));
    renderPage();
    expect(await screen.findByText('ブックマークリストが見つかりません')).toBeInTheDocument();
  });

  it('自分のリストでは合図で取り直さない', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'リスト' });
    fire();
    await new Promise((r) => setTimeout(r, 0));
    expect(mocked.getBookmarkList).toHaveBeenCalledTimes(1);
  });
});
