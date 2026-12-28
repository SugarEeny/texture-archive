import { describe, it, expect } from 'vitest';
import { mergePageAttributes } from './mergePageAttributes';
import type { ComicInfo } from '../../types/comicInfo';
import type { PageAttribute } from '../../types/pageAttribute';

function comicInfo(overrides: Partial<ComicInfo> = {}): ComicInfo {
  return { direction: null, pages: [], toc: [], ...overrides };
}

function attr(overrides: Partial<PageAttribute> & { page: number }): PageAttribute {
  return { type: null, doublePage: null, bookmark: null, ...overrides };
}

describe('mergePageAttributes', () => {
  it('両方空なら null', () => {
    expect(mergePageAttributes(null, [])).toBeNull();
  });

  it('comicInfo が null で attributes が空でなければ DB 由来だけの結果を返す', () => {
    const result = mergePageAttributes(null, [attr({ page: 1, type: 'Story' })]);
    expect(result).toEqual({ pages: [{ page: 1, type: 'Story', doublePage: null }], toc: [] });
  });

  it('cbz のみ: doublePage=false は null に丸める（未指定として扱う）', () => {
    const result = mergePageAttributes(
      comicInfo({
        pages: [
          { page: 1, type: 'FrontCover', doublePage: false },
          { page: 2, type: 'Story', doublePage: true }
        ]
      }),
      []
    );
    expect(result?.pages).toEqual([
      { page: 1, type: 'FrontCover', doublePage: null },
      { page: 2, type: 'Story', doublePage: true }
    ]);
  });

  it('DB 行はそのページを丸ごと置換する（フィールド単位に混ぜない）', () => {
    const result = mergePageAttributes(
      comicInfo({ pages: [{ page: 1, type: 'FrontCover', doublePage: true }] }),
      [attr({ page: 1, type: null, doublePage: false })]
    );
    // cbz の type='FrontCover' は残らず、DB の 3 値がそのまま入る
    expect(result?.pages).toEqual([{ page: 1, type: null, doublePage: false }]);
  });

  it('重なり: DB にあるページのみ置換し、他は cbz のまま残る', () => {
    const result = mergePageAttributes(
      comicInfo({
        pages: [
          { page: 1, type: 'FrontCover', doublePage: false },
          { page: 2, type: 'Story', doublePage: false }
        ]
      }),
      [attr({ page: 2, type: 'Story', doublePage: false })]
    );
    expect(result?.pages).toEqual([
      { page: 1, type: 'FrontCover', doublePage: null },
      { page: 2, type: 'Story', doublePage: false }
    ]);
  });

  it('DB 行だけのページを cbz のページ集合に足し込む（page 昇順）', () => {
    const result = mergePageAttributes(
      comicInfo({ pages: [{ page: 1, type: 'FrontCover', doublePage: false }] }),
      [attr({ page: 3, type: 'Story' })]
    );
    expect(result?.pages.map((p) => p.page)).toEqual([1, 3]);
  });

  describe('toc（章題）', () => {
    it('cbz の toc をそのまま残す', () => {
      const result = mergePageAttributes(comicInfo({ toc: [{ page: 1, title: '第1話' }] }), []);
      expect(result?.toc).toEqual([{ page: 1, title: '第1話' }]);
    });

    it('DB の bookmark（文字列）が同じページの cbz 章題を上書きする', () => {
      const result = mergePageAttributes(comicInfo({ toc: [{ page: 1, title: '第1話' }] }), [
        attr({ page: 1, bookmark: '第一話（改題）' })
      ]);
      expect(result?.toc).toEqual([{ page: 1, title: '第一話（改題）' }]);
    });

    it('DB の bookmark=null は同じページの cbz 章題を消す', () => {
      const result = mergePageAttributes(comicInfo({ toc: [{ page: 1, title: '第1話' }] }), [
        attr({ page: 1, bookmark: null })
      ]);
      expect(result?.toc).toEqual([]);
    });

    it('DB だけの bookmark はページを新規に足す', () => {
      const result = mergePageAttributes(comicInfo(), [attr({ page: 5, bookmark: '書き下ろし' })]);
      expect(result?.toc).toEqual([{ page: 5, title: '書き下ろし' }]);
    });

    it('page 昇順で返す', () => {
      const result = mergePageAttributes(
        comicInfo({
          toc: [
            { page: 5, title: 'E' },
            { page: 1, title: 'A' }
          ]
        }),
        [attr({ page: 3, bookmark: 'C' })]
      );
      expect(result?.toc.map((t) => t.page)).toEqual([1, 3, 5]);
    });
  });
});
