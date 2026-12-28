/**
 * 責務: ギャラリーのページサムネイルに乗せるバッジ（由来 / 種別ラベル / 見開き状態 / 章題有無）を
 *       ページ単位で組み立てる純関数
 * 利用元: 属性タブ（ページ属性の一括設定。予定）/ ギャラリーのページグリッド
 * 依存: types/comicInfo の ComicInfo（cbz 側）/ types/pageAttribute の PageAttribute（DB 側）/
 *       utils/pageAttributeDisplay の comicPageTypeLabel
 * 注意: 合成の優先順位は `mergePageAttributes` と同じ（DB 行はページを丸ごと置換。cbz の
 *       doublePage=false は「省略」と同義で拾わない）だが、`mergePageAttributes` を呼んで
 *       由来を後から別引きする形にはしない（由来と値を同時に持ちたいので、ここで直接合成する）。
 *       規則が 2 か所に分かれないよう、テストで `mergePageAttributes` の結果と矛盾しないことを
 *       1 件固定している。`source` は「DB 行（attributes にそのページの行がある）」を最優先し、
 *       無ければ cbz 側（pages または toc にそのページがある）を見る。3 値（typeLabel / spread /
 *       hasChapter）とも無いページは Map に入れない（数百ページでも疎なまま軽く保つ）。
 */
import type { ComicInfo } from '../types/comicInfo';
import type { PageAttribute } from '../types/pageAttribute';
import { comicPageTypeLabel } from './pageAttributeDisplay';

export type PageAttributeBadge = {
  /** DB 行があれば 'db'（cbz より優先）。無くて cbz にあれば 'cbz' */
  source: 'db' | 'cbz';
  /** 表紙 / 表紙の裏 / 本編 …。語彙外・未指定は null */
  typeLabel: string | null;
  /** 'single' = 単独表示（doublePage true）/ 'pair' = 見開き可（DB の false だけ）/ null */
  spread: 'single' | 'pair' | null;
  /** 章題あり（DB の bookmark または cbz の toc） */
  hasChapter: boolean;
};

type RawPage = { type: string | null; doublePage: boolean | null };

function toBadge(
  source: 'db' | 'cbz',
  raw: RawPage | undefined,
  hasChapter: boolean
): PageAttributeBadge | null {
  const typeLabel = raw?.type ? comicPageTypeLabel(raw.type) : null;
  const spread = raw?.doublePage === true ? 'single' : raw?.doublePage === false ? 'pair' : null;
  if (!typeLabel && !spread && !hasChapter) return null;
  return { source, typeLabel, spread, hasChapter };
}

/** 何か持つページだけを載せた疎な Map（数百ページでも軽い） */
export function buildPageAttributeBadges(
  comicInfo: ComicInfo | null,
  attributes: readonly PageAttribute[]
): ReadonlyMap<number, PageAttributeBadge> {
  const cbzPages = new Map<number, RawPage>();
  for (const p of comicInfo?.pages ?? []) {
    cbzPages.set(p.page, { type: p.type, doublePage: p.doublePage ? true : null });
  }

  const chapterPages = new Set<number>();
  for (const t of comicInfo?.toc ?? []) chapterPages.add(t.page);

  const dbPages = new Map<number, RawPage>();
  for (const attr of attributes) {
    dbPages.set(attr.page, { type: attr.type, doublePage: attr.doublePage });
    if (attr.bookmark === null) chapterPages.delete(attr.page);
    else chapterPages.add(attr.page);
  }

  const pageNumbers = new Set<number>([...cbzPages.keys(), ...chapterPages, ...dbPages.keys()]);
  const result = new Map<number, PageAttributeBadge>();
  for (const page of pageNumbers) {
    const isDb = dbPages.has(page);
    const badge = toBadge(
      isDb ? 'db' : 'cbz',
      isDb ? dbPages.get(page) : cbzPages.get(page),
      chapterPages.has(page)
    );
    if (badge) result.set(page, badge);
  }
  return result;
}
