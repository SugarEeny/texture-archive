import { describe, it, expect } from 'vitest';
import { buildPageAttributeBadges } from './pageAttributeBadges';
import { comicPageTypeLabel } from './pageAttributeDisplay';
import { mergePageAttributes } from '../hooks/viewer/mergePageAttributes';
import type { ComicInfo } from '../types/comicInfo';
import type { PageAttribute } from '../types/pageAttribute';

function comicInfo(overrides: Partial<ComicInfo> = {}): ComicInfo {
  return { direction: null, pages: [], toc: [], ...overrides };
}

function attr(overrides: Partial<PageAttribute> & { page: number }): PageAttribute {
  return { type: null, doublePage: null, bookmark: null, ...overrides };
}

describe('buildPageAttributeBadges', () => {
  it('DB のみ: source db でページ丸ごと反映する', () => {
    const badges = buildPageAttributeBadges(null, [attr({ page: 1, type: 'FrontCover' })]);
    expect(badges.get(1)).toEqual({
      source: 'db',
      typeLabel: '表紙',
      spread: null,
      hasChapter: false
    });
  });

  it('cbz のみ: source cbz', () => {
    const badges = buildPageAttributeBadges(
      comicInfo({ pages: [{ page: 1, type: 'Story', doublePage: false }] }),
      []
    );
    expect(badges.get(1)).toEqual({
      source: 'cbz',
      typeLabel: '本編',
      spread: null,
      hasChapter: false
    });
  });

  it('両方: DB が source を含めページ丸ごと置換し、cbz の type は無視する', () => {
    const badges = buildPageAttributeBadges(
      comicInfo({ pages: [{ page: 1, type: 'FrontCover', doublePage: true }] }),
      [attr({ page: 1, type: 'Story', doublePage: false })]
    );
    expect(badges.get(1)).toEqual({
      source: 'db',
      typeLabel: '本編',
      spread: 'pair',
      hasChapter: false
    });
  });

  it('cbz の doublePage=false は spread null（省略と同義。type があるのでバッジ自体は残る）', () => {
    const badges = buildPageAttributeBadges(
      comicInfo({ pages: [{ page: 2, type: 'Story', doublePage: false }] }),
      []
    );
    expect(badges.get(2)?.spread).toBeNull();
  });

  it('DB の doublePage=false は spread pair', () => {
    const badges = buildPageAttributeBadges(null, [attr({ page: 3, doublePage: false })]);
    expect(badges.get(3)?.spread).toBe('pair');
  });

  it('doublePage=true は spread single', () => {
    const badges = buildPageAttributeBadges(null, [attr({ page: 4, doublePage: true })]);
    expect(badges.get(4)?.spread).toBe('single');
  });

  it('語彙外の Type は typeLabel null だが、他の値があればバッジは残る', () => {
    const badges = buildPageAttributeBadges(null, [
      attr({ page: 5, type: 'NotARealType' as PageAttribute['type'], doublePage: true })
    ]);
    expect(badges.get(5)).toEqual({
      source: 'db',
      typeLabel: null,
      spread: 'single',
      hasChapter: false
    });
  });

  describe('章題', () => {
    it('DB の bookmark で hasChapter true', () => {
      const badges = buildPageAttributeBadges(null, [attr({ page: 6, bookmark: '第1話' })]);
      expect(badges.get(6)?.hasChapter).toBe(true);
    });

    it('cbz の toc で hasChapter true（source は cbz）', () => {
      const badges = buildPageAttributeBadges(
        comicInfo({ toc: [{ page: 7, title: '第2話' }] }),
        []
      );
      expect(badges.get(7)).toEqual({
        source: 'cbz',
        typeLabel: null,
        spread: null,
        hasChapter: true
      });
    });

    it('DB 行の bookmark=null は cbz の toc を消す（章題無しになる）', () => {
      const badges = buildPageAttributeBadges(comicInfo({ toc: [{ page: 8, title: '第3話' }] }), [
        attr({ page: 8, type: 'Story', bookmark: null })
      ]);
      expect(badges.get(8)).toEqual({
        source: 'db',
        typeLabel: '本編',
        spread: null,
        hasChapter: false
      });
    });
  });

  it('何も持たないページは Map に入らない', () => {
    const badges = buildPageAttributeBadges(
      comicInfo({ pages: [{ page: 1, type: null, doublePage: false }] }),
      [attr({ page: 2 })]
    );
    expect(badges.size).toBe(0);
  });

  it('mergePageAttributes と矛盾しない（同じ入力の type / doublePage を突き合わせる）', () => {
    const info = comicInfo({
      pages: [
        { page: 1, type: 'FrontCover', doublePage: false },
        { page: 2, type: 'Story', doublePage: true }
      ],
      toc: [{ page: 3, title: '書き下ろし' }]
    });
    const attributes = [
      attr({ page: 2, type: 'InnerCover', doublePage: false }),
      attr({ page: 3, type: null, doublePage: null, bookmark: '書き下ろし（改題）' })
    ];

    const badges = buildPageAttributeBadges(info, attributes);
    const merged = mergePageAttributes(info, attributes);
    expect(merged).not.toBeNull();

    for (const page of merged?.pages ?? []) {
      const badge = badges.get(page.page);
      const expectedTypeLabel = page.type ? comicPageTypeLabel(page.type) : null;
      expect(badge?.typeLabel ?? null).toBe(expectedTypeLabel);
      const expectedSpread =
        page.doublePage === true ? 'single' : page.doublePage === false ? 'pair' : null;
      expect(badge?.spread ?? null).toBe(expectedSpread);
    }
  });
});
