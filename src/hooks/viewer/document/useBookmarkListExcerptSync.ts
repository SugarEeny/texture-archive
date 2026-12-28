import { useEffect, useRef } from 'react';
import { api } from '../../../services/api';
import { logger } from '../../../utils/logger';
import { bookmarkListMetaAt } from '../../../utils/document/bookmarkListMeta';
import type { DocumentModel } from '../../../utils/document/documentModel';

interface Params {
  contentId: number;
  model: DocumentModel | null;
  /** 閲覧者自身のブックマークのうち、このファイルのもの（開いた時点の値。生きた state は見ない） */
  bookmarks: ReadonlyArray<{ id: number; positionStart: number }>;
}

/**
 * 小説を開いて本文の解析が済んだら、自分のブックマークの抜粋・章名を本文から計算し直して送る。
 * ブックマークリストの項目は入れた時点の写しを持つので、本文の差し替えに追従させるため。
 * 同じ model には二度送らない（StrictMode・再レンダー対策）。ブックマークの追加・編集では送らない。
 * 失敗は警告ログだけ（画面には何も出さない）。
 */
export function useBookmarkListExcerptSync({ contentId, model, bookmarks }: Params): void {
  const sentModelRef = useRef<DocumentModel | null>(null);

  useEffect(() => {
    if (!model || bookmarks.length === 0 || sentModelRef.current === model) return;
    sentModelRef.current = model;
    const items = bookmarks.flatMap((b) => {
      const { excerpt, chapterTitle } = bookmarkListMetaAt(model, b.positionStart);
      return excerpt === '' ? [] : [{ bookmarkId: b.id, excerpt, chapterTitle }];
    });
    if (items.length === 0) return;
    api.syncBookmarkListExcerpts(contentId, items).catch((e: unknown) => {
      logger.warn('bookmarkListExcerptSync', '抜粋の同期に失敗しました', { contentId, error: e });
    });
  }, [contentId, model, bookmarks]);
}
