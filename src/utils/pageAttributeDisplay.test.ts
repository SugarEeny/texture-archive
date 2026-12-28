import { describe, it, expect } from 'vitest';
import {
  COMIC_PAGE_TYPE_OPTIONS,
  describeCbzHint,
  comicPageTypeLabel
} from './pageAttributeDisplay';
// COMIC_PAGE_TYPES はテストからだけ import してよい（実装コードは import 禁止。
// src/types/pageAttribute.ts の取り決め）。
import { COMIC_PAGE_TYPES } from '../../server/routes/contents/pageAttributesSchema';
import type { ComicInfo } from '../types/comicInfo';

describe('COMIC_PAGE_TYPE_OPTIONS', () => {
  it('COMIC_PAGE_TYPES と同じ並びの value を持つ', () => {
    expect(COMIC_PAGE_TYPE_OPTIONS.map((o) => o.value)).toEqual([...COMIC_PAGE_TYPES]);
  });

  it('全ての選択肢にラベルが付く', () => {
    for (const o of COMIC_PAGE_TYPE_OPTIONS) {
      expect(o.label.length).toBeGreaterThan(0);
    }
  });
});

describe('comicPageTypeLabel', () => {
  it('語彙内の全 11 種をラベルへ変換し、語彙外・未知の文字列は null を返す', () => {
    for (const o of COMIC_PAGE_TYPE_OPTIONS) {
      expect(comicPageTypeLabel(o.value)).toBe(o.label);
    }
    expect(comicPageTypeLabel('NotARealType')).toBeNull();
  });
});

function makeComicInfo(overrides: Partial<ComicInfo> = {}): ComicInfo {
  return { direction: null, pages: [], toc: [], ...overrides };
}

describe('describeCbzHint', () => {
  it('comicInfo が null なら null を返す', () => {
    expect(describeCbzHint(null, 1)).toBeNull();
  });

  it('該当ページに指定が無ければ null を返す', () => {
    const comicInfo = makeComicInfo({ pages: [{ page: 2, type: null, doublePage: false }] });
    expect(describeCbzHint(comicInfo, 1)).toBeNull();
  });

  it('表紙のみ: type だけの1行を返す', () => {
    const comicInfo = makeComicInfo({
      pages: [{ page: 1, type: 'FrontCover', doublePage: false }]
    });
    expect(describeCbzHint(comicInfo, 1)).toBe(
      'cbz の ComicInfo にある値: 表紙（DB に保存すると上書きされます）'
    );
  });

  it('単独表示 + 章題: doublePage=true と toc をまとめて返す', () => {
    const comicInfo = makeComicInfo({
      pages: [{ page: 5, type: 'Story', doublePage: true }],
      toc: [{ page: 5, title: '第1話' }]
    });
    expect(describeCbzHint(comicInfo, 5)).toBe(
      'cbz の ComicInfo にある値: 本編 / 単独表示 / 章題「第1話」（DB に保存すると上書きされます）'
    );
  });

  it('doublePage=false は「単独表示」に含めない（省略と区別できないため）', () => {
    const comicInfo = makeComicInfo({
      pages: [{ page: 3, type: null, doublePage: false }]
    });
    expect(describeCbzHint(comicInfo, 3)).toBeNull();
  });

  it('未知の type は無視し、他の情報だけで組み立てる', () => {
    const comicInfo = makeComicInfo({
      pages: [{ page: 4, type: 'NotARealType', doublePage: true }]
    });
    expect(describeCbzHint(comicInfo, 4)).toBe(
      'cbz の ComicInfo にある値: 単独表示（DB に保存すると上書きされます）'
    );
  });

  it('toc のみ: 章題だけの1行を返す', () => {
    const comicInfo = makeComicInfo({ toc: [{ page: 7, title: '最終話' }] });
    expect(describeCbzHint(comicInfo, 7)).toBe(
      'cbz の ComicInfo にある値: 章題「最終話」（DB に保存すると上書きされます）'
    );
  });
});
