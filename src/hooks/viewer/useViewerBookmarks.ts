/**
 * 責務: ビューアーのしおり状態管理（楽観的更新）
 * 利用元: ContentsReadPage (ViewerBody)
 * 依存: api.addBookmark / api.updateBookmark / api.deleteBookmark
 * 注意: content.bookmarks を初期値とし、re-fetch なしで楽観的更新
 */
import { useState } from 'react';
import { api } from '../../services/api';
import type { ContentDetailBookmark } from '../../types/ui';

export function useViewerBookmarks(contentId: number, initial: ContentDetailBookmark[]) {
  const [bookmarks, setBookmarks] = useState(initial);

  async function handleAdd(page: number, comment?: string) {
    const bm = await api.addBookmark(contentId, page, comment);
    setBookmarks((prev) => [bm, ...prev]);
  }

  async function handleUpdate(bookmarkId: number, comment: string | null) {
    setBookmarks((prev) => prev.map((b) => (b.id === bookmarkId ? { ...b, comment } : b)));
    try {
      await api.updateBookmark(contentId, bookmarkId, comment);
    } catch {
      // 楽観的更新のロールバックは省略（再読込で戻る）
    }
  }

  async function handleDelete(bookmarkId: number) {
    setBookmarks((prev) => prev.filter((b) => b.id !== bookmarkId));
    try {
      await api.deleteBookmark(contentId, bookmarkId);
    } catch {
      // 楽観的削除のロールバックは省略（再読込で戻る）
    }
  }

  return { bookmarks, handleAdd, handleUpdate, handleDelete };
}
