import { buildFullText } from './offsetIndex';
import { snippetAt } from './snippet';
import { activeTocEntry } from './tocLookup';
import type { DocumentModel } from './documentModel';

/** リストへ写す抜粋の長さ（文字数） */
export const SNIPPET_LEN = 40;

export interface BookmarkListMeta {
  excerpt: string;
  chapterTitle: string | null;
}

/**
 * ブックマークリストの項目へ写す抜粋と章名を、位置（グローバルオフセット）から求める。
 * 本文の範囲外（末尾以降）を指す位置は、ビューアーが端へ寄せるのと同じく末尾 SNIPPET_LEN 文字を抜粋にする。
 * 本文が空なら excerpt は空文字。
 */
export function bookmarkListMetaAt(model: DocumentModel, offset: number): BookmarkListMeta {
  const total = buildFullText(model.blocks).length;
  const start = offset >= total ? Math.max(0, total - SNIPPET_LEN) : offset;
  return {
    excerpt: snippetAt(model, start, SNIPPET_LEN),
    chapterTitle: activeTocEntry(model.toc, offset)?.title ?? null
  };
}
