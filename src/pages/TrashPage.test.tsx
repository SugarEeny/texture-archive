import { render, screen, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import TrashPage from './TrashPage';
import { api } from '../services/api';
import { ApiError } from '../services/apiFetch';
import { invalidateCache } from '../hooks/useContentsCache';
import { subscribeContentsDeleted } from '../utils/contentDeletionBus';
import { resetContentsViewStoreForTest } from '../utils/contentsViewStore';
import {
  getContentsListTotalCount,
  resetContentsListTotalCountForTest
} from '../utils/contentsListTotalCountStore';

const mockRefetch = vi.fn();
const mockUseInfiniteContents = vi.fn(
  (_pageSize: number, _searchQuery: string, _options: Record<string, unknown>) => ({
    products: [],
    isLoading: false,
    hasMore: false,
    totalCount: 0,
    loadMore: vi.fn(),
    refetch: mockRefetch,
    cacheKey: 'trash-cache-key'
  })
);

// ContentList 自体の描画は ContentList.test.tsx が担当する。ここでは TrashPage が
// 何を渡しているか（空表示・復元/完全削除のハンドラ）だけを見る
let capturedListProps: Record<string, unknown> = {};
vi.mock('../components/contents/ContentList', () => ({
  default: (props: Record<string, unknown>) => {
    capturedListProps = props;
    return (
      <div data-testid='content-list-stub' data-cache-key={props.cacheKey as string}>
        {props.emptyState as React.ReactNode}
      </div>
    );
  }
}));

vi.mock('../hooks/useInfiniteContents', () => ({
  useInfiniteContents: (pageSize: number, searchQuery: string, options: Record<string, unknown>) =>
    mockUseInfiniteContents(pageSize, searchQuery, options)
}));

vi.mock('../services/api', () => ({
  api: {
    restoreContent: vi.fn().mockResolvedValue(undefined),
    restoreContents: vi.fn().mockResolvedValue(undefined),
    permanentDeleteContent: vi.fn().mockResolvedValue(undefined),
    permanentDeleteContents: vi.fn().mockResolvedValue(undefined)
  }
}));

vi.mock('../hooks/useContentsCache', () => ({ invalidateCache: vi.fn() }));

const mockClearSelection = vi.fn();
let mockSelectedIds = new Set<string>();
const mockBatchHandlers: {
  restore?: () => void | Promise<void>;
  permanentDelete?: () => void | Promise<void>;
} = {};

vi.mock('../contexts/ContentSelectionContext', () => ({
  useContentSelectionCtx: () => ({
    selectedIds: mockSelectedIds,
    selectionMode: false,
    selectedCount: 0,
    selectionModeRef: { current: false },
    isSelected: vi.fn(() => false),
    handleCardClick: vi.fn(),
    addToSelection: vi.fn(),
    clearSelection: mockClearSelection,
    registerBatchHandlers: (handlers: typeof mockBatchHandlers) => {
      Object.assign(mockBatchHandlers, handlers);
    },
    triggerBatch: vi.fn()
  })
}));

vi.mock('../contexts/useMasterData', () => ({
  useMasterData: () => ({ maturityRatings: [] })
}));

let mockSearchParams = new URLSearchParams();
vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  useSearchParams: () => [mockSearchParams, vi.fn()],
  useNavigationType: () => 'POP'
}));

const renderPage = async () => {
  await act(async () => {
    render(<TrashPage />);
  });
};

beforeEach(() => {
  vi.clearAllMocks();
  capturedListProps = {};
  mockSearchParams = new URLSearchParams();
  mockSelectedIds = new Set();
  delete mockBatchHandlers.restore;
  delete mockBatchHandlers.permanentDelete;
  localStorage.clear();
  resetContentsViewStoreForTest();
  resetContentsListTotalCountForTest();
  mockUseInfiniteContents.mockReturnValue({
    products: [],
    isLoading: false,
    hasMore: false,
    totalCount: 0,
    loadMore: vi.fn(),
    refetch: mockRefetch,
    cacheKey: 'trash-cache-key'
  });
});

describe('TrashPage', () => {
  describe('一覧の取得', () => {
    it('trash: true で取得する（削除済みのみを引く）', async () => {
      await renderPage();
      expect(mockUseInfiniteContents).toHaveBeenCalledWith(
        20,
        '',
        expect.objectContaining({ trash: true })
      );
    });

    // 通常一覧と同じ絞り込み UI を共有するため、URL のフィルタがそのまま効く必要がある
    it('URL のフィルタ・検索語をそのまま取得条件に渡す', async () => {
      mockSearchParams = new URLSearchParams('q=まんが&ct=manga');
      await renderPage();
      expect(mockUseInfiniteContents).toHaveBeenCalledWith(
        20,
        'まんが',
        expect.objectContaining({
          trash: true,
          filterState: expect.objectContaining({ contentTypes: ['manga'] })
        })
      );
    });

    // ゴミ箱で自然な既定は「最近消したものから」。URL に sort があればそちらを優先する
    it('sort 未指定なら削除日の新しい順を既定にする', async () => {
      await renderPage();
      expect(mockUseInfiniteContents).toHaveBeenCalledWith(
        20,
        '',
        expect.objectContaining({ sortState: [{ field: 'deletedAt', order: 'desc' }] })
      );
    });

    it('URL に sort があればそれを使う', async () => {
      mockSearchParams = new URLSearchParams('sort=title:asc');
      await renderPage();
      expect(mockUseInfiniteContents).toHaveBeenCalledWith(
        20,
        '',
        expect.objectContaining({ sortState: [{ field: 'title', order: 'asc' }] })
      );
    });

    // ヘッダーのドロワーは一覧と兄弟で props を渡せないためストア経由で件数を受け取る
    it('件数をヘッダー用ストアへ流す', async () => {
      mockUseInfiniteContents.mockReturnValue({
        products: [],
        isLoading: false,
        hasMore: false,
        totalCount: 12,
        loadMore: vi.fn(),
        refetch: mockRefetch,
        cacheKey: 'trash-cache-key'
      });
      await renderPage();
      expect(getContentsListTotalCount()).toBe(12);
    });
  });

  it('空表示はゴミ箱向けの文言になる', async () => {
    await renderPage();
    expect(screen.getByText('ゴミ箱は空です')).toBeInTheDocument();
  });

  describe('カードメニューからの単一操作', () => {
    it('復元すると API を呼び一覧キャッシュを捨てる', async () => {
      await renderPage();
      await act(async () => {
        await (capturedListProps.onRestore as (id: number) => Promise<void>)(7);
      });
      expect(api.restoreContent).toHaveBeenCalledWith(7);
      expect(invalidateCache).toHaveBeenCalled();
      expect(mockRefetch).toHaveBeenCalled();
    });

    it('完全削除は確認ダイアログを挟む', async () => {
      await renderPage();
      act(() => {
        (capturedListProps.onPermanentDelete as (id: number, title: string) => void)(7, '作品A');
      });
      expect(screen.getByRole('alertdialog')).toBeInTheDocument();
      expect(screen.getByText(/作品A/)).toBeInTheDocument();
      expect(api.permanentDeleteContent).not.toHaveBeenCalled();
    });

    it('確認後に完全削除し、削除バスへ通知する', async () => {
      const listener = vi.fn();
      const unsubscribe = subscribeContentsDeleted(listener);
      await renderPage();
      act(() => {
        (capturedListProps.onPermanentDelete as (id: number, title: string) => void)(7, '作品A');
      });
      await userEvent.click(screen.getByRole('button', { name: '削除する' }));
      expect(api.permanentDeleteContent).toHaveBeenCalledWith(7);
      expect(listener).toHaveBeenCalledWith([7], { permanent: true });
      unsubscribe();
    });

    // 完全削除のダイアログが「削除できません」に切り替わる配線（中身は DeleteBlockedBody のテスト）
    it('断られたら同じダイアログに理由を出す', async () => {
      vi.mocked(api.permanentDeleteContent).mockRejectedValueOnce(
        new ApiError(409, 'アップロード中です', { uploading: [{ id: 7, title: '作品A' }] })
      );
      await renderPage();
      act(() => {
        (capturedListProps.onPermanentDelete as (id: number, title: string) => void)(7, '作品A');
      });
      await userEvent.click(screen.getByRole('button', { name: '削除する' }));
      expect(await screen.findByText('アップロード中です')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '削除する' })).not.toBeInTheDocument();
    });

    it('キャンセルでは削除しない', async () => {
      await renderPage();
      act(() => {
        (capturedListProps.onPermanentDelete as (id: number, title: string) => void)(7, '作品A');
      });
      await userEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      expect(api.permanentDeleteContent).not.toHaveBeenCalled();
    });
  });

  describe('選択モードバーからの一括操作', () => {
    it('一括復元を Context へ登録し、選択中の id で実行して選択を解除する', async () => {
      mockSelectedIds = new Set(['1', '2']);
      await renderPage();
      await act(async () => {
        await mockBatchHandlers.restore?.();
      });
      expect(api.restoreContents).toHaveBeenCalledWith([1, 2]);
      expect(mockClearSelection).toHaveBeenCalled();
    });

    // 取り返しがつかないので件数を見せてから実行する
    it('一括完全削除は件数付きの確認ダイアログを挟む', async () => {
      mockSelectedIds = new Set(['1', '2', '3']);
      await renderPage();
      act(() => {
        mockBatchHandlers.permanentDelete?.();
      });
      expect(screen.getByRole('alertdialog')).toBeInTheDocument();
      // 文言は DeleteConfirmDialog に合わせて「選択した N 件」（数字の前後に空白）
      expect(screen.getByText(/選択した 3 件/)).toBeInTheDocument();
      expect(api.permanentDeleteContents).not.toHaveBeenCalled();
    });

    it('確認後に一括完全削除して選択を解除する', async () => {
      mockSelectedIds = new Set(['1', '2']);
      await renderPage();
      act(() => {
        mockBatchHandlers.permanentDelete?.();
      });
      await userEvent.click(screen.getByRole('button', { name: '削除する' }));
      expect(api.permanentDeleteContents).toHaveBeenCalledWith([1, 2]);
      expect(mockClearSelection).toHaveBeenCalled();
    });
  });
});
