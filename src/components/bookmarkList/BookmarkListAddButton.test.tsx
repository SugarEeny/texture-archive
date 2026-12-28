import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useIsMobileLayout } from '@/hooks/useIsMobileLayout';

vi.mock('@/hooks/useIsMobileLayout', () => ({ useIsMobileLayout: vi.fn(() => false) }));
vi.mock('../../services/api', () => ({
  api: {
    getBookmarkLists: vi.fn().mockResolvedValue([]),
    createBookmarkList: vi.fn(),
    getBookmarkListMemberships: vi.fn().mockResolvedValue([]),
    addBookmarkListItem: vi.fn(),
    removeBookmarkListItem: vi.fn()
  }
}));
vi.mock('../../utils/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

import { api } from '../../services/api';
import {
  resetBookmarkListsStoreForTest,
  seedBookmarkListsForTest
} from '../../utils/bookmarkListsStore';
import { BookmarkListAddButton } from './BookmarkListAddButton';
import { createMockBookmarkList } from '../../test-utils/mockBookmarkListDetail';

const mocked = api as unknown as Record<string, ReturnType<typeof vi.fn>>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useIsMobileLayout).mockReturnValue(false);
  resetBookmarkListsStoreForTest();
  seedBookmarkListsForTest([
    createMockBookmarkList({ name: 'リスト1', sortOrder: 1, itemCount: 2 })
  ]);
  mocked.getBookmarkListMemberships.mockResolvedValue([]);
});

describe('BookmarkListAddButton', () => {
  it('閉じている間は所属を取得しない', () => {
    render(<BookmarkListAddButton bookmarkId={10} />);
    expect(screen.getByRole('button', { name: 'リストに追加' })).toBeInTheDocument();
    expect(mocked.getBookmarkListMemberships).not.toHaveBeenCalled();
  });

  it('PC: ボタンでポップオーバーが開き、前面（z-[80]）に出る', async () => {
    render(<BookmarkListAddButton bookmarkId={10} />);
    fireEvent.click(screen.getByRole('button', { name: 'リストに追加' }));
    expect(await screen.findByRole('checkbox', { name: /リスト1/ })).toBeInTheDocument();
    expect(mocked.getBookmarkListMemberships).toHaveBeenCalledWith(10);
    expect(document.querySelector('[data-slot="popover-content"]')?.className).toContain('z-[80]');
  });

  it('SP: 下シートで開き、「完了」で閉じる', async () => {
    vi.mocked(useIsMobileLayout).mockReturnValue(true);
    render(<BookmarkListAddButton bookmarkId={10} />);
    fireEvent.click(screen.getByRole('button', { name: 'リストに追加' }));
    expect(await screen.findByTestId('bookmark-sheet-panel')).toBeInTheDocument();
    expect(document.querySelector('[data-slot="popover-content"]')).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: '完了' }));
    await waitFor(() =>
      expect(screen.queryByTestId('bookmark-sheet-panel')).not.toBeInTheDocument()
    );
  });

  it('icon 版は文字を出さず aria-label だけ持つ', () => {
    render(<BookmarkListAddButton bookmarkId={10} variant='icon' />);
    const btn = screen.getByRole('button', { name: 'リストに追加' });
    expect(btn).toHaveAttribute('title', 'リストに追加');
    expect(btn.textContent).toBe('');
  });

  it('meta を追加時に渡す', async () => {
    mocked.addBookmarkListItem.mockResolvedValue({ itemCount: 3 });
    render(<BookmarkListAddButton bookmarkId={10} excerpt='抜粋' chapterTitle='第1章' />);
    fireEvent.click(screen.getByRole('button', { name: 'リストに追加' }));
    const row = await screen.findByRole('checkbox', { name: /リスト1/ });
    await waitFor(() => expect(mocked.getBookmarkListMemberships).toHaveBeenCalled());
    fireEvent.click(row);
    await waitFor(() =>
      expect(mocked.addBookmarkListItem).toHaveBeenCalledWith(1, 10, {
        excerpt: '抜粋',
        chapterTitle: '第1章'
      })
    );
  });
});
