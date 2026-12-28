import { describe, it, expect } from 'vitest';
import { buildPageGroupHints, withForcedSinglePages } from './comicInfoHints';
import type { PageHintSource, PageHintPage } from './mergePageAttributes';

function source(pages: Partial<PageHintPage>[]): PageHintSource {
  return {
    toc: [],
    pages: pages.map((p, i) => ({
      page: p.page ?? i + 1,
      type: p.type ?? null,
      doublePage: p.doublePage ?? null
    }))
  };
}

describe('buildPageGroupHints', () => {
  it('source が null なら null を返す', () => {
    expect(buildPageGroupHints(null)).toBeNull();
  });

  it('doublePage=true のページを forceSingle に入れる', () => {
    const hints = buildPageGroupHints(source([{}, { doublePage: true }, {}, { doublePage: true }]));
    expect([...(hints?.forceSingle ?? [])].sort((a, b) => a - b)).toEqual([2, 4]);
  });

  it('doublePage=false のページを forcePair に入れる', () => {
    const hints = buildPageGroupHints(
      source([{}, { doublePage: false }, {}, { doublePage: false }])
    );
    expect([...(hints?.forcePair ?? [])].sort((a, b) => a - b)).toEqual([2, 4]);
  });

  it('doublePage=null（未指定）は forceSingle にも forcePair にも入らない', () => {
    const hints = buildPageGroupHints(source([{}, {}, {}]));
    expect(hints?.forceSingle.size).toBe(0);
    expect(hints?.forcePair.size).toBe(0);
  });

  describe('coverPages', () => {
    it('先頭に連続する FrontCover の枚数を返す', () => {
      const hints = buildPageGroupHints(
        source([{ type: 'FrontCover' }, { type: 'FrontCover' }, { type: 'Story' }])
      );
      expect(hints?.coverPages).toBe(2);
    });

    // InnerCover は「表紙の内側（表2）」で、次のページと向かい合う。単独にするとペアがずれる
    it('InnerCover は表紙として数えず、ペアに入る', () => {
      const hints = buildPageGroupHints(
        source([{ type: 'FrontCover' }, { type: 'InnerCover' }, { type: 'Story' }])
      );
      expect(hints?.coverPages).toBe(1);
    });

    // 表紙が無い cbz でも従来の「1ページ目は単独」を維持する
    it('先頭が表紙でなければ 1 を返す', () => {
      const hints = buildPageGroupHints(source([{ type: 'Story' }, { type: 'Story' }]));
      expect(hints?.coverPages).toBe(1);
    });

    it('Type が無くても 1 を返す', () => {
      expect(buildPageGroupHints(source([{}, {}]))?.coverPages).toBe(1);
    });

    it('途中の FrontCover では伸ばさない', () => {
      const hints = buildPageGroupHints(
        source([{ type: 'Story' }, { type: 'FrontCover' }, { type: 'Story' }])
      );
      expect(hints?.coverPages).toBe(1);
    });

    it('表紙1枚なら 1（従来と同じ）', () => {
      const hints = buildPageGroupHints(source([{ type: 'FrontCover' }, { type: 'Story' }]));
      expect(hints?.coverPages).toBe(1);
    });

    it('ページが飛んでいたら連続とみなさない', () => {
      const hints = buildPageGroupHints(
        source([
          { page: 1, type: 'FrontCover' },
          { page: 3, type: 'FrontCover' }
        ])
      );
      expect(hints?.coverPages).toBe(1);
    });

    it('BackCover は表紙として数えない', () => {
      const hints = buildPageGroupHints(source([{ type: 'BackCover' }, { type: 'Story' }]));
      expect(hints?.coverPages).toBe(1);
    });
  });
});

describe('withForcedSinglePages', () => {
  it('psd ページが無ければ hints をそのまま返す（同じ参照）', () => {
    const hints = buildPageGroupHints(source([{}, {}]));
    expect(withForcedSinglePages(hints, new Set())).toBe(hints);
  });

  it('hints が null でも psd ページがあれば既定値（coverPages: 1）で forceSingle を作る', () => {
    const result = withForcedSinglePages(null, new Set([3]));
    expect(result?.coverPages).toBe(1);
    expect([...(result?.forceSingle ?? [])]).toEqual([3]);
    expect(result?.forcePair.size).toBe(0);
  });

  it('既存の forcePair にあった psd ページは forcePair から外れ forceSingle に入る（他のページはそのまま）', () => {
    const hints = buildPageGroupHints(
      source([{}, { doublePage: false }, {}, { doublePage: false }])
    );
    const result = withForcedSinglePages(hints, new Set([2]));
    expect([...(result?.forceSingle ?? [])].sort((a, b) => a - b)).toEqual([2]);
    expect([...(result?.forcePair ?? [])].sort((a, b) => a - b)).toEqual([4]);
  });
});
