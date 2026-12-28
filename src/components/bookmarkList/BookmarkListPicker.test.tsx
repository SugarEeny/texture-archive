import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { BookmarkListDto } from '../../types/bookmarkList';

vi.mock('../../services/api', () => ({
  api: {
    getBookmarkLists: vi.fn(),
    createBookmarkList: vi.fn(),
    getBookmarkListMemberships: vi.fn(),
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
import { BookmarkListPicker } from './BookmarkListPicker';
import { createMockBookmarkList } from '../../test-utils/mockBookmarkListDetail';

const mocked = api as unknown as Record<string, ReturnType<typeof vi.fn>>;

function bl(id: number, itemCount = 0): BookmarkListDto {
  return createMockBookmarkList({ id, name: `リスト${id}`, sortOrder: id, itemCount });
}

beforeEach(() => {
  vi.clearAllMocks();
  resetBookmarkListsStoreForTest();
  mocked.getBookmarkLists.mockResolvedValue([]);
  mocked.getBookmarkListMemberships.mockResolvedValue([1]);
});

describe('BookmarkListPicker', () => {
  it('所属しているリストにチェックが付き、件数が出る', async () => {
    seedBookmarkListsForTest([bl(1, 18), bl(2, 7)]);
    render(<BookmarkListPicker bookmarkId={10} />);
    const first = await screen.findByRole('checkbox', { name: /リスト1/ });
    await waitFor(() => expect(first).toHaveAttribute('aria-checked', 'true'));
    expect(screen.getByRole('checkbox', { name: /リスト2/ })).toHaveAttribute(
      'aria-checked',
      'false'
    );
    expect(screen.getByText('18')).toBeInTheDocument();
  });

  it('他人の共有リストは候補に出さない', async () => {
    seedBookmarkListsForTest([
      bl(1),
      createMockBookmarkList({ id: 2, name: '他人の', isOwner: false, ownerName: 'mika' })
    ]);
    render(<BookmarkListPicker bookmarkId={10} />);
    await screen.findByRole('checkbox', { name: /リスト1/ });
    expect(screen.queryByRole('checkbox', { name: /他人の/ })).toBeNull();
  });

  it('クリックで追加し、meta を渡す', async () => {
    seedBookmarkListsForTest([bl(1, 18), bl(2, 7)]);
    mocked.addBookmarkListItem.mockResolvedValue({ itemCount: 8 });
    render(<BookmarkListPicker bookmarkId={10} meta={{ excerpt: '抜粋' }} />);
    const second = await screen.findByRole('checkbox', { name: /リスト2/ });
    await waitFor(() => expect(mocked.getBookmarkListMemberships).toHaveBeenCalled());
    fireEvent.click(second);
    await waitFor(() => expect(second).toHaveAttribute('aria-checked', 'true'));
    expect(mocked.addBookmarkListItem).toHaveBeenCalledWith(2, 10, { excerpt: '抜粋' });
  });

  it('失敗するとエラー文を role=alert で出す', async () => {
    seedBookmarkListsForTest([bl(1), bl(2)]);
    mocked.addBookmarkListItem.mockRejectedValue(new Error('x'));
    render(<BookmarkListPicker bookmarkId={10} />);
    const second = await screen.findByRole('checkbox', { name: /リスト2/ });
    await waitFor(() => expect(mocked.getBookmarkListMemberships).toHaveBeenCalled());
    fireEvent.click(second);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'ブックマークリストへの追加に失敗しました'
    );
  });

  it('リストが 0 件のときは案内を出す', async () => {
    seedBookmarkListsForTest([]);
    render(<BookmarkListPicker bookmarkId={10} />);
    expect(await screen.findByText('ブックマークリストがまだありません')).toBeInTheDocument();
  });

  it('「新しいリストを作る」から名前を入れて作成し、そのまま追加する', async () => {
    seedBookmarkListsForTest([bl(1)]);
    mocked.createBookmarkList.mockResolvedValue(bl(5));
    mocked.addBookmarkListItem.mockResolvedValue({ itemCount: 1 });
    render(<BookmarkListPicker bookmarkId={10} />);
    fireEvent.click(await screen.findByRole('button', { name: '新しいリストを作る' }));
    const input = screen.getByRole('textbox', { name: 'リスト名' });
    const create = screen.getByRole('button', { name: '作成' });
    expect(create).toBeDisabled();
    fireEvent.change(input, { target: { value: '  新しい  ' } });
    fireEvent.click(create);
    await waitFor(() =>
      expect(mocked.createBookmarkList).toHaveBeenCalledWith('新しい', 'bookmark')
    );
    await waitFor(() => expect(mocked.addBookmarkListItem).toHaveBeenCalledWith(5, 10, undefined));
    await waitFor(() => expect(screen.queryByRole('textbox')).not.toBeInTheDocument());
  });

  it('onDone があれば「完了」ボタンを出す', async () => {
    seedBookmarkListsForTest([bl(1)]);
    const onDone = vi.fn();
    render(<BookmarkListPicker bookmarkId={10} variant='sheet' onDone={onDone} />);
    fireEvent.click(await screen.findByRole('button', { name: '完了' }));
    expect(onDone).toHaveBeenCalled();
  });
});
