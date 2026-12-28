import type { BookmarkEntry } from '../components/viewer/list/bookmarkEntry';

/** テスト用の BookmarkEntry ファクトリ（既定は画像の p.27・注釈なし）。 */
export function makeBookmarkEntry(over: Partial<BookmarkEntry> = {}): BookmarkEntry {
  const id = over.id ?? 1;
  return {
    id,
    bookmark: {
      id,
      fileIndex: 0,
      positionStart: 27,
      positionEnd: null,
      comment: null,
      createdAt: ''
    },
    kind: 'image',
    label: 'p.27',
    // 詳細の見出しは既定で label に揃える（label だけ上書きしたテストが詳細でもその文言を探せるように）
    detailLabel: over.label ?? 'p.27',
    gotoLabel: 'このページへ移動',
    thumbUrl: '/thumb.jpg',
    isRange: false,
    isWholeTrack: false,
    position: 27,
    positionEnd: null,
    score: null,
    tags: [],
    comment: null,
    hasAnnotation: false,
    ...over
  };
}
