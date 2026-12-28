import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../services/api', () => ({
  api: { getBookmarkLists: vi.fn(), getSharedVisibilitySetting: vi.fn() }
}));

import { api } from '../../services/api';
import { resetSharedVisibilitySettingForTest } from '../../utils/sharedVisibilitySettingStore';

import { BookmarkListsSection } from './BookmarkListsSection';
import {
  resetBookmarkListsStoreForTest,
  seedBookmarkListsForTest
} from '../../utils/bookmarkListsStore';
import {
  getBookmarkListDialogState,
  resetBookmarkListDialogForTest
} from '../../utils/bookmarkListDialogStore';
import { createMockBookmarkList } from '../../test-utils/mockBookmarkListDetail';

const list = (id: number, name: string) =>
  createMockBookmarkList({
    id,
    name,
    sortOrder: id,
    createdAt: `2026-12-0${id}T00:00:00.000Z`,
    updatedAt: '2026-12-10T00:00:00.000Z'
  });

beforeEach(() => {
  resetSharedVisibilitySettingForTest();
  vi.mocked(api.getSharedVisibilitySetting).mockResolvedValue({
    bookmarkLists: true,
    contentLists: true,
    playlists: true,
    dashboards: true
  });
  resetBookmarkListsStoreForTest();
  resetBookmarkListDialogForTest();
  seedBookmarkListsForTest([list(1, 'A'), list(2, 'B')]);
});

describe('BookmarkListsSection', () => {
  it('行のクリックで /bookmark-lists/:id へ遷移し、現在地の行に aria-current が付く', async () => {
    const navigate = vi.fn();
    render(<BookmarkListsSection pathname='/bookmark-lists/2' navigate={navigate} />);
    expect(screen.getByRole('button', { name: 'B' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'A' })).not.toHaveAttribute('aria-current');
    await userEvent.click(screen.getByRole('button', { name: 'A' }));
    expect(navigate).toHaveBeenCalledWith('/bookmark-lists/1');
  });

  it('末尾の「新しいブックマークリスト」で作成ダイアログを開く', async () => {
    render(<BookmarkListsSection pathname='/contents' navigate={vi.fn()} />);
    await userEvent.click(screen.getByText('新しいブックマークリスト'));
    expect(getBookmarkListDialogState().mode).toBe('create');
  });

  it('自分の行のあとに他人の共有リストが並び、他人の行に「…」は無い', async () => {
    seedBookmarkListsForTest([
      createMockBookmarkList({ id: 3, name: 'M', isOwner: false, ownerName: 'mika', sortOrder: 0 }),
      list(1, 'A'),
      list(2, 'B')
    ]);
    render(<BookmarkListsSection pathname='/contents' navigate={vi.fn()} />);
    await screen.findByText('M');
    const names = screen.getAllByTestId('bookmark-list-nav-item').map((e) => e.textContent);
    expect(names[0]).toContain('A');
    expect(names[1]).toContain('B');
    expect(names[2]).toContain('M');
    expect(screen.queryByRole('button', { name: 'M の操作' })).toBeNull();
  });

  it('自分の行だけ並べ替え可能（sortable）で、他人の行は掴めない', async () => {
    seedBookmarkListsForTest([
      list(1, 'A'),
      createMockBookmarkList({ id: 3, name: 'M', isOwner: false, ownerName: 'mika', sortOrder: 0 })
    ]);
    render(<BookmarkListsSection pathname='/contents' navigate={vi.fn()} />);
    await screen.findByText('M');
    const rows = screen.getAllByTestId('bookmark-list-nav-item');
    expect(rows[0].parentElement).toHaveAttribute('aria-roledescription', 'sortable');
    expect(rows[1].parentElement).not.toHaveAttribute('aria-roledescription');
  });

  it('設定がオフなら他人の行を出さない（自分の行は残る）', async () => {
    vi.mocked(api.getSharedVisibilitySetting).mockResolvedValue({
      bookmarkLists: false,
      contentLists: true,
      playlists: true,
      dashboards: true
    });
    seedBookmarkListsForTest([
      list(1, 'A'),
      createMockBookmarkList({ id: 3, name: 'M', isOwner: false, ownerName: 'mika' })
    ]);
    render(<BookmarkListsSection pathname='/contents' navigate={vi.fn()} />);
    await screen.findByText('A');
    await waitFor(() => expect(api.getSharedVisibilitySetting).toHaveBeenCalled());
    expect(screen.queryByText('M')).toBeNull();
  });

  it('「…」から編集・削除のダイアログを開く', async () => {
    render(<BookmarkListsSection pathname='/contents' navigate={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'A の操作' }));
    await userEvent.click(await screen.findByText('名前とアイコンを編集'));
    expect(getBookmarkListDialogState()).toEqual({ mode: 'edit', listId: 1 });

    await userEvent.click(screen.getByRole('button', { name: 'B の操作' }));
    await userEvent.click(await screen.findByText('削除'));
    expect(getBookmarkListDialogState()).toEqual({ mode: 'delete', listId: 2 });
  });
});
