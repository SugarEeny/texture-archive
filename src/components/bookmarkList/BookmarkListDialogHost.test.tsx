import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BookmarkListDto } from '../../types/bookmarkList';

vi.mock('../../services/api', () => ({
  api: {
    getBookmarkLists: vi.fn().mockResolvedValue([]),
    createBookmarkList: vi.fn(),
    updateBookmarkList: vi.fn(),
    deleteBookmarkList: vi.fn()
  }
}));

import { api } from '../../services/api';
import { BookmarkListDialogHost } from './BookmarkListDialogHost';
import {
  openCreateBookmarkListDialog,
  openEditBookmarkListDialog,
  openDeleteBookmarkListDialog,
  getBookmarkListDialogState,
  resetBookmarkListDialogForTest
} from '../../utils/bookmarkListDialogStore';
import {
  resetBookmarkListsStoreForTest,
  seedBookmarkListsForTest
} from '../../utils/bookmarkListsStore';
import { createMockBookmarkList } from '../../test-utils/mockBookmarkListDetail';

const mocked = api as unknown as Record<string, ReturnType<typeof vi.fn>>;

function bl(over: Partial<BookmarkListDto> = {}): BookmarkListDto {
  return createMockBookmarkList({ name: '気になる場面', itemCount: 3, ...over });
}

beforeEach(() => {
  vi.clearAllMocks();
  resetBookmarkListDialogForTest();
  resetBookmarkListsStoreForTest();
  mocked.getBookmarkLists.mockResolvedValue([]);
});

describe('BookmarkListDialogHost', () => {
  it('閉じているときは何も出さない', () => {
    render(<BookmarkListDialogHost />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('作成すると既定アイコンで API を呼び、ダイアログを閉じる', async () => {
    mocked.createBookmarkList.mockResolvedValue(bl({ id: 9, name: '新規' }));
    render(<BookmarkListDialogHost />);
    openCreateBookmarkListDialog();
    const input = await screen.findByLabelText('ブックマークリスト名');
    expect(input).toHaveValue('');
    expect(screen.getByRole('button', { name: '作成' })).toBeDisabled();

    await userEvent.type(input, '新規');
    await userEvent.click(screen.getByRole('button', { name: '作成' }));
    await waitFor(() =>
      expect(mocked.createBookmarkList).toHaveBeenCalledWith('新規', 'bookmark', false)
    );
    await waitFor(() => expect(getBookmarkListDialogState().mode).toBe('closed'));
  });

  it('作成でスイッチを入れると isShared: true で作る', async () => {
    mocked.createBookmarkList.mockResolvedValue(bl({ id: 9, name: '新規' }));
    render(<BookmarkListDialogHost />);
    openCreateBookmarkListDialog();
    await userEvent.type(await screen.findByLabelText('ブックマークリスト名'), '新規');
    await userEvent.click(screen.getByRole('switch'));
    await userEvent.click(screen.getByRole('button', { name: '作成' }));
    await waitFor(() =>
      expect(mocked.createBookmarkList).toHaveBeenCalledWith('新規', 'bookmark', true)
    );
  });

  it('編集は今の共有状態が初期値で、update に isShared が乗る', async () => {
    seedBookmarkListsForTest([bl({ isShared: true })]);
    mocked.updateBookmarkList.mockResolvedValue(bl());
    render(<BookmarkListDialogHost />);
    openEditBookmarkListDialog(1);
    const sw = await screen.findByRole('switch');
    expect(sw).toBeChecked();
    await userEvent.click(sw);
    await userEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() =>
      expect(mocked.updateBookmarkList).toHaveBeenCalledWith(1, {
        name: '気になる場面',
        icon: 'bookmark',
        isShared: false
      })
    );
  });

  it('編集は既存の名前で開き、保存で updateBookmarkList を呼ぶ', async () => {
    seedBookmarkListsForTest([bl()]);
    mocked.updateBookmarkList.mockResolvedValue(bl({ name: '改名' }));
    render(<BookmarkListDialogHost />);
    openEditBookmarkListDialog(1);
    const input = await screen.findByLabelText('ブックマークリスト名');
    expect(input).toHaveValue('気になる場面');
    expect(screen.getByText('ブックマークリストを編集')).toBeInTheDocument();

    await userEvent.clear(input);
    await userEvent.type(input, '改名');
    await userEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() =>
      expect(mocked.updateBookmarkList).toHaveBeenCalledWith(1, {
        name: '改名',
        icon: 'bookmark',
        isShared: false
      })
    );
    await waitFor(() => expect(getBookmarkListDialogState().mode).toBe('closed'));
  });

  // 削除は取り返しがつかないので、確認ダイアログを経ずに API を呼ばない
  it('削除は確認してから実行し、キャンセルなら呼ばない', async () => {
    seedBookmarkListsForTest([bl()]);
    mocked.deleteBookmarkList.mockResolvedValue(undefined);
    render(<BookmarkListDialogHost />);
    openDeleteBookmarkListDialog(1);
    await screen.findByText('ブックマークリストを削除');
    expect(screen.getByText(/「気になる場面」を削除します/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(mocked.deleteBookmarkList).not.toHaveBeenCalled();

    openDeleteBookmarkListDialog(1);
    await userEvent.click(await screen.findByRole('button', { name: '削除' }));
    await waitFor(() => expect(mocked.deleteBookmarkList).toHaveBeenCalledWith(1));
    await waitFor(() => expect(getBookmarkListDialogState().mode).toBe('closed'));
  });
});
