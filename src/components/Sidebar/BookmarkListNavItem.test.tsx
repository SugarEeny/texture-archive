import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../services/api', () => ({
  api: { getBookmarkLists: vi.fn(), updateBookmarkList: vi.fn() }
}));

import { api } from '../../services/api';
import { BookmarkListNavItem } from './BookmarkListNavItem';
import {
  resetBookmarkListsStoreForTest,
  seedBookmarkListsForTest
} from '../../utils/bookmarkListsStore';
import {
  getBookmarkListDialogState,
  resetBookmarkListDialogForTest
} from '../../utils/bookmarkListDialogStore';
import { createMockBookmarkList } from '../../test-utils/mockBookmarkListDetail';
import type { BookmarkListDto } from '../../types/bookmarkList';

const mocked = api as unknown as Record<string, ReturnType<typeof vi.fn>>;

function renderItem(over: Partial<BookmarkListDto> = {}) {
  const list = createMockBookmarkList({ id: 1, name: 'A', ...over });
  seedBookmarkListsForTest([list]);
  render(<BookmarkListNavItem list={list} active={false} onClick={vi.fn()} />);
}

beforeEach(() => {
  vi.clearAllMocks();
  resetBookmarkListsStoreForTest();
  resetBookmarkListDialogForTest();
});

describe('BookmarkListNavItem', () => {
  it('他人の行は所有者名を出し、「…」と共有中の印を出さない', () => {
    renderItem({ isOwner: false, ownerName: 'mika', isShared: true });
    expect(screen.getByText('mika')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'A の操作' })).toBeNull();
    expect(screen.queryByLabelText('共有中')).toBeNull();
  });

  it('自分の共有中の行は「共有中」の印を出す', () => {
    renderItem({ isShared: true });
    expect(screen.getByLabelText('共有中')).toBeInTheDocument();
  });

  it('自分の共有していない行は印を出さない', () => {
    renderItem({ isShared: false });
    expect(screen.queryByLabelText('共有中')).toBeNull();
  });

  it('「…」は 編集 / 共有する / 削除 の順で、共有すると isShared: true で更新する', async () => {
    mocked.updateBookmarkList.mockResolvedValue(createMockBookmarkList({ id: 1, isShared: true }));
    renderItem({ isShared: false });
    await userEvent.click(screen.getByRole('button', { name: 'A の操作' }));
    const items = (await screen.findAllByRole('menuitem')).map((e) => e.textContent);
    expect(items).toEqual(['名前とアイコンを編集', '共有する', '削除']);
    await userEvent.click(screen.getByText('共有する'));
    expect(mocked.updateBookmarkList).toHaveBeenCalledWith(1, { isShared: true });
  });

  it('共有中は「共有をやめる」で isShared: false にする', async () => {
    mocked.updateBookmarkList.mockResolvedValue(createMockBookmarkList({ id: 1 }));
    renderItem({ isShared: true });
    await userEvent.click(screen.getByRole('button', { name: 'A の操作' }));
    await userEvent.click(await screen.findByText('共有をやめる'));
    expect(mocked.updateBookmarkList).toHaveBeenCalledWith(1, { isShared: false });
  });

  it('編集・削除はダイアログを開く', async () => {
    renderItem();
    await userEvent.click(screen.getByRole('button', { name: 'A の操作' }));
    await userEvent.click(await screen.findByText('名前とアイコンを編集'));
    expect(getBookmarkListDialogState()).toEqual({ mode: 'edit', listId: 1 });
    await userEvent.click(screen.getByRole('button', { name: 'A の操作' }));
    await userEvent.click(await screen.findByText('削除'));
    expect(getBookmarkListDialogState()).toEqual({ mode: 'delete', listId: 1 });
  });
});
