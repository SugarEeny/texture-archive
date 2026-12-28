/**
 * DB → ComicInfo.xml（サーバの buildComicInfoXml）→ サーバ読み取り（parseComicInfo）/
 * フロント取り込み（parseComicInfoXml）の往復を固定するテスト。
 * 既定の jsdom 環境で、サーバの純関数をそのまま import する（DOM 非依存なので問題ない）。
 * `server/routes/contents/comicInfo.ts` の `toPayload`（非 export）と同じ変換を
 * `toComicInfoPayload` として手元に複製している（「相当」の実装）。
 */
import { describe, it, expect } from 'vitest';
import { buildComicInfoXml } from '../../../server/helpers/comicInfo/buildComicInfoXml';
import { creatorTypeToComicInfoRole } from '../../../server/helpers/comicInfo/comicInfoVocabulary';
import type {
  ComicInfoSource,
  ComicInfoSourcePage
} from '../../../server/helpers/comicInfo/comicInfoSource';
import {
  parseComicInfo,
  type ComicInfoData
} from '../../../server/helpers/comicInfo/parseComicInfo';
import { parseComicInfoXml } from './parseComicInfoXml';
import { mapRole } from './roleMap';
import { mergePageAttributes } from '../../hooks/viewer/mergePageAttributes';
import { buildPageGroupHints } from '../../hooks/viewer/comicInfoHints';
import type { ComicInfo } from '../../types/comicInfo';
import type { PageAttribute, ComicPageType } from '../../types/pageAttribute';

function page(overrides: Partial<ComicInfoSourcePage> & { page: number }): ComicInfoSourcePage {
  return { type: null, doublePage: null, bookmark: null, isWide: null, ...overrides };
}

/** 実データ風ケース1: シリーズありの購入作品。表紙2枚 + forcePair 非対称の題材(page5) を含む */
function seriesPurchaseSource(): ComicInfoSource {
  return {
    title: '第1巻',
    seriesTitle: '魔女の旅',
    volNumber: 1,
    releaseDate: new Date('2019-08-10T00:00:00.000Z'),
    url: 'https://example.com/product/1',
    publisherName: 'さんぷる社',
    maturityRatingId: 'all',
    contentTypeId: 'manga',
    readingDirection: 'rtl',
    creators: [
      { name: '山田太郎', creatorTypeId: 'author' },
      { name: '佐藤次郎', creatorTypeId: 'scenario' },
      { name: '鈴木花子', creatorTypeId: 'illust' },
      { name: '田中三郎', creatorTypeId: 'voice' }
    ],
    tagNames: ['ファンタジー', '冒険'],
    pages: [
      page({ page: 1, type: 'FrontCover' }),
      page({ page: 2, type: 'FrontCover' }),
      page({ page: 3, type: 'Story', bookmark: '第1話' }),
      page({ page: 4, type: 'Story', doublePage: true }),
      // 明示的な見開き不可（false）。isWide=true と食い違わせて非対称を露出させる
      page({ page: 5, type: 'Story', doublePage: false, isWide: true }),
      page({ page: 6, type: 'BackCover' })
    ]
  };
}

/** 実データ風ケース2: シリーズ無しのサブスク作品。ltr・作者欄なし・タグ1件 */
function subscriptionSource(): ComicInfoSource {
  return {
    title: '今週の一枚 vol.12',
    seriesTitle: null,
    volNumber: null,
    releaseDate: null,
    url: null,
    publisherName: null,
    maturityRatingId: null,
    contentTypeId: 'cg',
    readingDirection: 'ltr',
    creators: [
      { name: 'サークルABC', creatorTypeId: 'illust' },
      { name: '無名', creatorTypeId: 'music' }
    ],
    tagNames: ['オリジナル'],
    pages: [page({ page: 1 }), page({ page: 2, type: 'Story', isWide: false })]
  };
}

/** buildComicInfoXml → parseComicInfo までを1回で行う */
function roundTripServerRead(source: ComicInfoSource): ComicInfoData {
  const { xml } = buildComicInfoXml(source);
  const data = parseComicInfo(xml);
  if (!data) throw new Error('parseComicInfo が null を返した（テストのXML組み立てを確認）');
  return data;
}

/** `server/routes/contents/comicInfo.ts` の toPayload 相当（0始まり→1始まり + toc 抽出） */
function toComicInfoPayload(data: ComicInfoData): ComicInfo {
  const pages = data.pages.map((p) => ({
    page: p.image + 1,
    type: p.type,
    doublePage: p.doublePage
  }));
  const toc = data.pages.flatMap((p) =>
    p.bookmark === null ? [] : [{ page: p.image + 1, title: p.bookmark }]
  );
  return { direction: data.direction, pages, toc };
}

/** 1ページ目は type が null なら FrontCover を補う、という buildComicInfoXml の既定を反映した期待値 */
function expectedTypeForPage(sourcePage: ComicInfoSourcePage): string | null {
  if (sourcePage.type !== null) return sourcePage.type;
  return sourcePage.page === 1 ? 'FrontCover' : null;
}

describe('ComicInfo 往復 — 不動点A（サーバ読み取り）', () => {
  it.each([
    ['シリーズあり購入作品', seriesPurchaseSource],
    ['シリーズ無しサブスク作品', subscriptionSource]
  ])(
    '%s: pageCount・各ページの type/bookmark・doublePage(true集合) が一致する',
    (_label, makeSource) => {
      const source = makeSource();
      const data = roundTripServerRead(source);

      expect(data.pageCount).toBe(source.pages.length);
      expect(data.pages).toHaveLength(source.pages.length);

      const maxImage = data.pages.reduce((max, p) => Math.max(max, p.image), -1);
      expect(maxImage).toBe(data.pages.length - 1);

      for (const sourcePage of source.pages) {
        const read = data.pages.find((p) => p.image === sourcePage.page - 1);
        expect(read).toBeDefined();
        expect(read?.type).toBe(expectedTypeForPage(sourcePage));
        expect(read?.bookmark).toBe(sourcePage.bookmark);
      }

      const expectedTruePages = source.pages
        .filter((p) => (p.doublePage ?? p.isWide) === true)
        .map((p) => p.page)
        .sort((a, b) => a - b);
      const actualTruePages = data.pages
        .filter((p) => p.doublePage)
        .map((p) => p.image + 1)
        .sort((a, b) => a - b);
      expect(actualTruePages).toEqual(expectedTruePages);
    }
  );

  it('rtl は rtl のまま戻る', () => {
    const data = roundTripServerRead(seriesPurchaseSource());
    expect(data.direction).toBe('rtl');
  });

  it('ltr は規格上の左綴じ表現が無いため null に戻る（既知の非可逆）', () => {
    const data = roundTripServerRead(subscriptionSource());
    expect(data.direction).toBeNull();
  });

  it('readingDirection が無く contentTypeId が manga なら右綴じとして戻る（既定埋めの非対称）', () => {
    const source = { ...seriesPurchaseSource(), readingDirection: null } as ComicInfoSource;
    const data = roundTripServerRead(source);
    expect(data.direction).toBe('rtl');
  });
});

describe('ComicInfo 往復 — 不動点B（見え方）', () => {
  it('XML 経由と DB 直接で coverPages / forceSingle が一致する。forcePair は非対称', () => {
    const source = seriesPurchaseSource();
    const data = roundTripServerRead(source);

    const xmlHints = buildPageGroupHints(mergePageAttributes(toComicInfoPayload(data), []));

    const attributes: PageAttribute[] = source.pages.map((p) => ({
      page: p.page,
      type: p.type as ComicPageType | null,
      doublePage: p.doublePage,
      bookmark: p.bookmark
    }));
    const dbHints = buildPageGroupHints(mergePageAttributes(null, attributes));

    expect(xmlHints).not.toBeNull();
    expect(dbHints).not.toBeNull();
    expect(xmlHints?.coverPages).toBe(dbHints?.coverPages);
    expect([...(xmlHints?.forceSingle ?? [])].sort()).toEqual(
      [...(dbHints?.forceSingle ?? [])].sort()
    );

    // page5 は DB 側では doublePage=false（明示の見開き不可）で forcePair に入るが、
    // ComicInfo の DoublePage=false は「省略」と区別できないため round trip で消える
    // （mergePageAttributes のコメント参照）。ペアの組み方（自動判定）自体は変わらない。
    expect(xmlHints?.forcePair.size).toBe(0);
    expect(dbHints?.forcePair.has(5)).toBe(true);
  });
});

describe('ComicInfo 往復 — 不動点C（取り込み側）', () => {
  it('シリーズあり: title/seriesName は Series 優先、scenario は author、voice は消える', () => {
    const source = seriesPurchaseSource();
    const { xml } = buildComicInfoXml(source);
    const extracted = parseComicInfoXml(xml);
    expect(extracted).not.toBeNull();
    if (!extracted) throw new Error('unreachable');

    const expectedSeries = source.seriesTitle ?? source.title;
    expect(extracted.seriesName).toBe(expectedSeries);
    // 非対称: Title(話サブタイトル)は書いていないので、title も Series 優先の値に揃う
    expect(extracted.title).toBe(expectedSeries);
    expect(extracted.publisher).toBe(source.publisherName ?? undefined);
    expect(extracted.volNumber).toBe(source.volNumber ?? undefined);
    expect(extracted.releaseDate).toBe('2019-08-10');
    expect(extracted.tagNames).toEqual(source.tagNames);

    const finalCreators = extracted.creators.map((c) => ({
      name: c.name,
      creatorTypeId: mapRole('comicinfo', c.sourceRole)
    }));
    expect(finalCreators).toEqual([
      { name: '山田太郎', creatorTypeId: 'author' },
      // 非対称: scenario で書いた佐藤次郎も Writer に合流し、author として戻る
      { name: '佐藤次郎', creatorTypeId: 'author' },
      { name: '鈴木花子', creatorTypeId: 'illust' }
      // 田中三郎（voice）は ComicInfo に写せないため戻らない
    ]);
  });

  it('シリーズ無し: Series が無ければ title でそのまま埋まり、日付・巻数・出版社は undefined', () => {
    const source = subscriptionSource();
    const { xml } = buildComicInfoXml(source);
    const extracted = parseComicInfoXml(xml);
    expect(extracted).not.toBeNull();
    if (!extracted) throw new Error('unreachable');

    expect(extracted.seriesName).toBe(source.title);
    expect(extracted.title).toBe(source.title);
    expect(extracted.publisher).toBeUndefined();
    expect(extracted.volNumber).toBeUndefined();
    expect(extracted.releaseDate).toBeUndefined();
    expect(extracted.tagNames).toEqual(source.tagNames);

    const finalCreators = extracted.creators.map((c) => ({
      name: c.name,
      creatorTypeId: mapRole('comicinfo', c.sourceRole)
    }));
    // 非対称: 無名（music）は消え、illust のサークルABC だけが戻る
    expect(finalCreators).toEqual([{ name: 'サークルABC', creatorTypeId: 'illust' }]);
  });

  it('creatorTypeToComicInfoRole が null を返す役割は書き出しにすら現れない（前提の再確認）', () => {
    expect(creatorTypeToComicInfoRole('voice')).toBeNull();
    expect(creatorTypeToComicInfoRole('music')).toBeNull();
  });
});
