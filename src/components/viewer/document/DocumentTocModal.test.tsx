import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DocTocEntry } from '../../../utils/document/documentModel';
import { DocumentTocModal, type DocumentBookmarkItem } from './DocumentTocModal';
import {
  resetBookmarkListsStoreForTest,
  seedBookmarkListsForTest
} from '../../../utils/bookmarkListsStore';
import { createMockBookmarkList } from '../../../test-utils/mockBookmarkListDetail';

vi.mock('@/hooks/useIsMobileLayout', () => ({ useIsMobileLayout: () => false }));
vi.mock('../../../services/api', () => ({
  api: {
    getBookmarkLists: vi.fn().mockResolvedValue([]),
    getBookmarkListMemberships: vi.fn().mockResolvedValue([]),
    addBookmarkListItem: vi.fn().mockResolvedValue({ itemCount: 1 }),
    removeBookmarkListItem: vi.fn()
  }
}));
const { api } = await import('../../../services/api');

beforeEach(() => {
  resetBookmarkListsStoreForTest();
  seedBookmarkListsForTest([
    createMockBookmarkList({ name: 'リスト1', sortOrder: 1, itemCount: 0 })
  ]);
});

const toc: DocTocEntry[] = [
  { level: 1, title: '第一部', offset: 0, blockIndex: 0 },
  { level: 2, title: '一章', offset: 100, blockIndex: 3 },
  { level: 2, title: '二章', offset: 500, blockIndex: 9 }
];

const bookmarks: DocumentBookmarkItem[] = [
  {
    id: 1,
    positionStart: 120,
    positionEnd: null,
    comment: null,
    snippet: '点ブックマークの抜粋',
    chapterTitle: '一章'
  },
  {
    id: 2,
    positionStart: 300,
    positionEnd: 340,
    comment: 'メモ',
    snippet: '範囲ブックマークの抜粋',
    chapterTitle: null
  }
];

function setup(overrides?: Partial<Parameters<typeof DocumentTocModal>[0]>) {
  const props = {
    open: true,
    onOpenChange: vi.fn(),
    toc,
    bookmarks,
    currentOffset: 150,
    onJumpOffset: vi.fn(),
    onEditBookmark: vi.fn(),
    ...overrides
  };
  render(<DocumentTocModal {...props} />);
  return props;
}

describe('DocumentTocModal', () => {
  it('目次エントリを表示し、タップでジャンプして閉じる', () => {
    const props = setup();
    fireEvent.click(screen.getByText('二章'));
    expect(props.onJumpOffset).toHaveBeenCalledWith(500);
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });

  it('しおりタブに切り替えるとしおり一覧を表示する', () => {
    setup();
    fireEvent.click(screen.getByRole('tab', { name: /ブックマーク/ }));
    expect(screen.getByText('点ブックマークの抜粋')).toBeInTheDocument();
    expect(screen.getByText('範囲ブックマークの抜粋')).toBeInTheDocument();
    expect(screen.getByText('メモ')).toBeInTheDocument();
  });

  it('しおり行タップでジャンプ、編集ボタンで onEditBookmark', () => {
    const props = setup();
    fireEvent.click(screen.getByRole('tab', { name: /ブックマーク/ }));
    fireEvent.click(screen.getByText('範囲ブックマークの抜粋'));
    expect(props.onJumpOffset).toHaveBeenCalledWith(300);

    fireEvent.click(screen.getAllByRole('button', { name: '編集' })[1]);
    expect(props.onEditBookmark).toHaveBeenCalledWith(bookmarks[1]);
  });

  it('しおり行の「リストに追加」で、抜粋と章名を写してリストへ入れる', async () => {
    setup();
    fireEvent.click(screen.getByRole('tab', { name: /ブックマーク/ }));
    fireEvent.click(screen.getAllByRole('button', { name: 'リストに追加' })[0]);
    fireEvent.click(await screen.findByRole('checkbox', { name: /リスト1/ }));
    await waitFor(() =>
      expect(api.addBookmarkListItem).toHaveBeenCalledWith(1, 1, {
        excerpt: '点ブックマークの抜粋',
        chapterTitle: '一章'
      })
    );
  });

  it('しおりが空のときは空状態を表示する', () => {
    setup({ bookmarks: [] });
    fireEvent.click(screen.getByRole('tab', { name: /ブックマーク/ }));
    expect(screen.getByText(/ブックマークはありません/)).toBeInTheDocument();
  });

  it('現在位置の直近の目次エントリを強調する', () => {
    setup({ currentOffset: 150 });
    // offset 100（一章）が currentOffset 以下で最大 → aria-current
    expect(screen.getByText('一章').closest('[aria-current]')).not.toBeNull();
  });
});
