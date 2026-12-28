/**
 * 責務: 動画・音声ブックマーク（点/範囲＋コメント, ms、音声は曲単体も）の状態管理（楽観的更新・positionStart 昇順）。
 * 利用元: useMomentEditor（→ VideoViewerBody / 音声ビューアー）
 * 依存: api.addBookmark / api.addTrackBookmark / api.updateBookmark / api.deleteBookmark
 * 注意: content.bookmarks を初期値とし re-fetch なしで楽観更新。範囲は positionEnd(ms) を渡す。
 *       曲単体（handleAddTrack）はサーバーが同じ曲の既存行を 200 で返すので、id で重複排除して足す。
 *       handleEdit（編集モーダルの保存）は楽観更新しない: 保存が成功してから一覧へ反映し、
 *       失敗はそのまま投げる（モーダルが閉じずに失敗を見せられるように）。positionEnd が
 *       undefined なら範囲は触らない（曲単体）。
 */
import { useMemo, useState } from 'react';
import { api } from '../../services/api';
import type { ContentDetailBookmark } from '../../types/ui';

const byStart = (a: ContentDetailBookmark, b: ContentDetailBookmark) =>
  a.positionStart - b.positionStart;

export function useVideoBookmarks(contentId: number, initial: ContentDetailBookmark[]) {
  const [bookmarks, setBookmarks] = useState(initial);
  const sorted = useMemo(() => [...bookmarks].sort(byStart), [bookmarks]);

  async function handleAdd(
    positionStart: number,
    comment?: string,
    positionEnd?: number,
    fileIndex?: number
  ) {
    const bm = await api.addBookmark(contentId, positionStart, comment, positionEnd, fileIndex);
    setBookmarks((prev) => [...prev, bm]);
  }

  async function handleAddTrack(fileIndex: number) {
    const bm = await api.addTrackBookmark(contentId, fileIndex);
    setBookmarks((prev) => (prev.some((b) => b.id === bm.id) ? prev : [...prev, bm]));
  }

  async function handleUpdate(bookmarkId: number, comment: string | null) {
    setBookmarks((prev) => prev.map((b) => (b.id === bookmarkId ? { ...b, comment } : b)));
    await api.updateBookmark(contentId, bookmarkId, comment).catch(() => {});
  }

  async function handleEdit(
    bookmarkId: number,
    comment: string | null,
    positionEnd?: number | null
  ) {
    if (positionEnd === undefined) await api.updateBookmark(contentId, bookmarkId, comment);
    else await api.updateBookmark(contentId, bookmarkId, comment, positionEnd);
    setBookmarks((prev) =>
      prev.map((b) =>
        b.id !== bookmarkId
          ? b
          : { ...b, comment, ...(positionEnd === undefined ? {} : { positionEnd }) }
      )
    );
  }

  async function handleDelete(bookmarkId: number) {
    setBookmarks((prev) => prev.filter((b) => b.id !== bookmarkId));
    await api.deleteBookmark(contentId, bookmarkId).catch(() => {});
  }

  return {
    bookmarks: sorted,
    handleAdd,
    handleAddTrack,
    handleUpdate,
    handleEdit,
    handleDelete
  };
}
