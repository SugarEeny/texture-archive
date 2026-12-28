import { describe, it, expect } from 'vitest';
import {
  bookmarkAddChoices,
  resolveCurrentMomentBookmarkId,
  resolveCurrentPageBookmarkId,
  resolveCurrentTrackBookmarkId
} from './bookmarkCurrent';
import type { BookmarkEntry } from './bookmarkEntry';

function entry(id: number, position: number, positionEnd: number | null = null): BookmarkEntry {
  return {
    id,
    bookmark: {
      id,
      fileIndex: 0,
      positionStart: position,
      positionEnd,
      comment: null,
      createdAt: ''
    },
    kind: 'image',
    label: '',
    detailLabel: '',
    gotoLabel: '',
    thumbUrl: '',
    isRange: positionEnd != null,
    isWholeTrack: false,
    position,
    positionEnd,
    score: null,
    tags: [],
    comment: null,
    hasAnnotation: false
  };
}

describe('resolveCurrentPageBookmarkId', () => {
  const entries = [entry(1, 3), entry(2, 42), entry(3, 43)];

  it('単ページが当たる', () => expect(resolveCurrentPageBookmarkId(entries, [42])).toBe(2));
  it('単ページが外れる', () => expect(resolveCurrentPageBookmarkId(entries, [10])).toBeNull());
  it('見開きの片方だけ当たる', () => expect(resolveCurrentPageBookmarkId(entries, [2, 3])).toBe(1));
  it('見開きの両方が当たると一覧で最初の行', () =>
    expect(resolveCurrentPageBookmarkId(entries, [43, 42])).toBe(2));
  it('同じページに複数あれば一覧で最初', () =>
    expect(resolveCurrentPageBookmarkId([entry(7, 5), entry(8, 5)], [5])).toBe(7));
  it('空配列・空一覧は null', () => {
    expect(resolveCurrentPageBookmarkId(entries, [])).toBeNull();
    expect(resolveCurrentPageBookmarkId([], [1])).toBeNull();
  });
});

describe('resolveCurrentMomentBookmarkId', () => {
  it('範囲を含むならその範囲', () => {
    const entries = [entry(1, 1000), entry(2, 10000, 20000), entry(3, 30000)];
    expect(resolveCurrentMomentBookmarkId(entries, 15000)).toBe(2);
  });

  it('範囲が重なるときは開始が最も遅いもの', () => {
    const entries = [entry(1, 10000, 50000), entry(2, 20000, 40000)];
    expect(resolveCurrentMomentBookmarkId(entries, 30000)).toBe(2);
  });

  it('範囲の中が点より優先される（点が範囲の中にあっても範囲を含むものを選ぶ）', () => {
    const entries = [entry(1, 10000, 50000), entry(2, 20000)];
    expect(resolveCurrentMomentBookmarkId(entries, 30000)).toBe(1);
  });

  it('含む範囲が無ければ開始が今以前で最も遅い行（直前）', () => {
    const entries = [entry(1, 1000), entry(2, 5000), entry(3, 9000)];
    expect(resolveCurrentMomentBookmarkId(entries, 7000)).toBe(2);
  });

  it('終わった範囲も直前として扱う', () => {
    const entries = [entry(1, 1000, 2000), entry(2, 9000)];
    expect(resolveCurrentMomentBookmarkId(entries, 5000)).toBe(1);
  });

  it('500ms の許容幅: 開始の少し手前でも当たる', () => {
    expect(resolveCurrentMomentBookmarkId([entry(1, 5000)], 4500)).toBe(1);
    expect(resolveCurrentMomentBookmarkId([entry(1, 5000)], 4499)).toBeNull();
  });

  it('500ms の許容幅: 範囲の終わりを少し過ぎても含む扱い', () => {
    const entries = [entry(1, 1000, 2000), entry(2, 2200)];
    // 2400 は範囲 1 の終わり + 400ms。範囲を含むものが優先される
    expect(resolveCurrentMomentBookmarkId(entries, 2400)).toBe(1);
  });

  it('最初より手前は null・空は null', () => {
    expect(resolveCurrentMomentBookmarkId([entry(1, 5000)], 0)).toBeNull();
    expect(resolveCurrentMomentBookmarkId([], 1000)).toBeNull();
  });
});

describe('bookmarkAddChoices', () => {
  it('単ページは 1 件', () => {
    expect(bookmarkAddChoices([42], 'ltr')).toEqual([
      { pages: [42], label: '今のページ（p.42）をブックマーク' }
    ]);
  });

  it('見開き ltr は左から p.42 / p.43 + 両方', () => {
    expect(bookmarkAddChoices([42, 43], 'ltr')).toEqual([
      { pages: [42], label: 'p.42 をブックマーク' },
      { pages: [43], label: 'p.43 をブックマーク' },
      { pages: [42, 43], label: '両方をブックマーク' }
    ]);
  });

  it('見開き rtl は左から p.43 → p.42', () => {
    const choices = bookmarkAddChoices([42, 43], 'rtl');
    expect(choices.map((c) => c.label)).toEqual([
      'p.43 をブックマーク',
      'p.42 をブックマーク',
      '両方をブックマーク'
    ]);
    expect(choices[2].pages).toEqual([42, 43]);
  });

  it('ttb は ltr と同じ順', () => {
    expect(bookmarkAddChoices([1, 2], 'ttb').map((c) => c.pages)).toEqual([[1], [2], [1, 2]]);
  });

  it('空配列は 0 件', () => expect(bookmarkAddChoices([], 'ltr')).toEqual([]));
});

describe('resolveCurrentTrackBookmarkId', () => {
  const on = (fileIndex: number, e: BookmarkEntry): BookmarkEntry => ({
    ...e,
    bookmark: { ...e.bookmark, fileIndex }
  });
  const entries = [
    on(0, entry(1, 1000)),
    on(0, entry(2, 5000, 8000)),
    on(1, entry(3, 2000)),
    on(1, entry(4, 6000))
  ];

  it('fileIndex が null なら null', () => {
    expect(resolveCurrentTrackBookmarkId(entries, null, 5000)).toBeNull();
  });

  it('同じトラックの範囲を含む行を返す', () => {
    expect(resolveCurrentTrackBookmarkId(entries, 0, 7000)).toBe(2);
  });

  it('別トラックの行には当たらない', () => {
    expect(resolveCurrentTrackBookmarkId(entries, 1, 7000)).toBe(4);
    expect(resolveCurrentTrackBookmarkId(entries, 2, 7000)).toBeNull();
  });

  it('直前の行と 500ms の許容幅・最初より手前は null', () => {
    expect(resolveCurrentTrackBookmarkId(entries, 1, 3000)).toBe(3);
    expect(resolveCurrentTrackBookmarkId(entries, 1, 1600)).toBe(3);
    expect(resolveCurrentTrackBookmarkId(entries, 1, 1400)).toBeNull();
  });
  describe('曲単体', () => {
    const whole = (id: number, fileIndex: number): BookmarkEntry => ({
      ...on(fileIndex, entry(id, 0)),
      isWholeTrack: true
    });

    it('点・範囲に当たらなければその曲の曲単体の行を返す', () => {
      const list = [whole(10, 0), on(0, entry(11, 5000, 8000)), whole(12, 1)];
      expect(resolveCurrentTrackBookmarkId(list, 0, 1000)).toBe(10);
      expect(resolveCurrentTrackBookmarkId(list, 1, 1000)).toBe(12);
    });

    it('点・範囲に当たればそちらが優先される', () => {
      const list = [whole(10, 0), on(0, entry(11, 5000, 8000))];
      expect(resolveCurrentTrackBookmarkId(list, 0, 6000)).toBe(11);
    });

    it('曲単体を「直前の点」として拾わない（点・範囲が無ければ曲単体）', () => {
      expect(resolveCurrentTrackBookmarkId([whole(10, 0)], 0, 99999)).toBe(10);
    });

    it('曲単体が無く点にも当たらなければ null', () => {
      expect(resolveCurrentTrackBookmarkId([whole(12, 1)], 0, 0)).toBeNull();
    });
  });
});
