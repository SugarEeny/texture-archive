import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumentAnnotationModal, type DocumentAnnotationTarget } from './DocumentAnnotationModal';
import {
  resetBookmarkListsStoreForTest,
  seedBookmarkListsForTest
} from '../../../utils/bookmarkListsStore';
import { createMockBookmarkList } from '../../../test-utils/mockBookmarkListDetail';

vi.mock('@/hooks/useIsMobileLayout', () => ({ useIsMobileLayout: () => false }));
vi.mock('../../../contexts/useTagData', () => ({
  useTagData: () => ({ allTags: [], tagCategories: [] })
}));
vi.mock('../../../services/api', () => ({
  api: {
    getBookmarkLists: vi.fn().mockResolvedValue([]),
    getBookmarkListMemberships: vi.fn().mockResolvedValue([]),
    addBookmarkListItem: vi.fn().mockResolvedValue({ itemCount: 1 }),
    removeBookmarkListItem: vi.fn()
  }
}));
const { api } = await import('../../../services/api');

function setup(bookmarkId: number | null) {
  const target: DocumentAnnotationTarget = {
    offset: 1200,
    snippet: 'ひとつだけ願いが叶うなら',
    comment: '',
    bookmarkId
  };
  render(
    <DocumentAnnotationModal
      open
      onOpenChange={vi.fn()}
      target={target}
      annotation={null}
      onSave={vi.fn()}
      onDelete={vi.fn()}
      listChapterTitle='第2章'
    />
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  resetBookmarkListsStoreForTest();
  seedBookmarkListsForTest([
    createMockBookmarkList({ name: 'リスト1', sortOrder: 1, itemCount: 0 })
  ]);
});

describe('DocumentAnnotationModal のリストに追加', () => {
  it('既存のしおりでは「リストに追加」から抜粋と章名を写して入れる', async () => {
    setup(42);
    fireEvent.click(screen.getByRole('button', { name: /リストに追加/ }));
    fireEvent.click(await screen.findByRole('checkbox', { name: /リスト1/ }));
    await waitFor(() =>
      expect(api.addBookmarkListItem).toHaveBeenCalledWith(1, 42, {
        excerpt: 'ひとつだけ願いが叶うなら',
        chapterTitle: '第2章'
      })
    );
  });

  // まだ保存していないしおりには id が無く、リストは id で参照するため入れられない
  it('新しいしおり（未保存）では出さない', () => {
    setup(null);
    expect(screen.queryByRole('button', { name: /リストに追加/ })).toBeNull();
  });
});
