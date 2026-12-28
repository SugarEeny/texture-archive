// DB から集めた1作品分のスナップショット（ComicInfoSource）から ComicInfo.xml を組み立てる。
// 純関数・決定的（同じ入力 → 同じバイト列）。手書きの文字列組み立て（fast-xml-parser の
// XMLBuilder は deprecated のため使わない）。要素順は ComicInfo v2 の xsd に従う。
import {
  creatorTypeToComicInfoRole,
  maturityToAgeRating,
  resolveManga,
  COMIC_PAGE_TYPES,
  MDC_NOTES_SIGNATURE
} from './comicInfoVocabulary';
import type {
  ComicInfoSource,
  ComicInfoSourcePage,
  ComicInfoBuildResult,
  ComicInfoDropped
} from './comicInfoSource';

const INDENT = '  ';
const COMIC_PAGE_TYPE_SET = new Set<string>(COMIC_PAGE_TYPES);

/** TAB(0x09) / LF(0x0A) / CR(0x0D) だけを許す。他の 0x00-0x1F は XML 1.0 が禁じる制御文字 */
function isAllowedControlCode(code: number): boolean {
  return code === 0x09 || code === 0x0a || code === 0x0d;
}

/** XML 1.0 が禁じる C0 制御文字を除去する（文字コードで逐次判定する） */
function stripControlChars(value: string): string {
  let result = '';
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 && !isAllowedControlCode(code)) continue;
    result += value[i];
  }
  return result;
}

function escapeText(value: string): string {
  return stripControlChars(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(value: string): string {
  return escapeText(value).replace(/"/g, '&quot;');
}

function push(lines: string[], line: string | null): void {
  if (line !== null) lines.push(line);
}

/** 値が無ければ要素そのものを省略する（`null` = 要素を出さない） */
function element(tag: string, value: string | number | null): string | null {
  if (value === null) return null;
  return `${INDENT}<${tag}>${escapeText(String(value))}</${tag}>`;
}

/** Year が無ければ Month/Day も出さない（3つセットの既定省略） */
function buildDateLines(releaseDate: Date | null): string[] {
  if (releaseDate === null) return [];
  const lines: string[] = [];
  push(lines, element('Year', releaseDate.getUTCFullYear()));
  push(lines, element('Month', releaseDate.getUTCMonth() + 1));
  push(lines, element('Day', releaseDate.getUTCDate()));
  return lines;
}

function buildHeaderLines(source: ComicInfoSource): string[] {
  const lines: string[] = [];
  push(lines, element('Title', source.title));
  push(lines, element('Series', source.seriesTitle ?? source.title));
  push(lines, element('Number', source.volNumber !== null ? source.volNumber : null));
  push(lines, element('Notes', MDC_NOTES_SIGNATURE));
  lines.push(...buildDateLines(source.releaseDate));
  return lines;
}

/**
 * creatorTypeId で Writer/Penciller へ振り分ける。ComicInfo のカンマ区切りに
 * エスケープが無いため、ASCII カンマを含む name は書かずに dropped へ積む。
 */
function bucketCreators(
  creators: ComicInfoSource['creators'],
  droppedNames: string[]
): { writer: string[]; penciller: string[] } {
  const writer: string[] = [];
  const penciller: string[] = [];
  for (const creator of creators) {
    const role = creatorTypeToComicInfoRole(creator.creatorTypeId);
    if (role === null || creator.name.includes(',')) {
      droppedNames.push(creator.name);
      continue;
    }
    (role === 'Writer' ? writer : penciller).push(creator.name);
  }
  return { writer, penciller };
}

/** カンマを含むタグは Tags のカンマ区切りに書けないため dropped へ積む */
function bucketTags(tagNames: string[], droppedNames: string[]): string[] {
  const kept: string[] = [];
  for (const tag of tagNames) {
    if (tag.includes(',')) {
      droppedNames.push(tag);
      continue;
    }
    kept.push(tag);
  }
  return kept;
}

function buildBibliographicLines(source: ComicInfoSource, dropped: ComicInfoDropped): string[] {
  const lines: string[] = [];

  const { writer, penciller } = bucketCreators(source.creators, dropped.creators);
  if (writer.length > 0) push(lines, element('Writer', writer.join(', ')));
  if (penciller.length > 0) push(lines, element('Penciller', penciller.join(', ')));

  push(lines, element('Publisher', source.publisherName));

  const tags = bucketTags(source.tagNames, dropped.tags);
  if (tags.length > 0) push(lines, element('Tags', tags.join(', ')));

  push(lines, element('Web', source.url));
  push(lines, element('PageCount', source.pages.length));
  push(lines, element('Manga', resolveManga(source.readingDirection, source.contentTypeId)));
  push(lines, element('AgeRating', maturityToAgeRating(source.maturityRatingId)));

  return lines;
}

/**
 * 1ページ分の `<Page />` 行。語彙外の Type は落として dropped.pageTypes へ積み、
 * 1ページ目は type が無ければ FrontCover を既定で埋める。DoublePage は
 * `doublePage ?? isWide` が true の時だけ書く（false/null/isWide null は省略）。
 */
function buildPageLine(
  page: ComicInfoSourcePage,
  isFirst: boolean,
  droppedPageTypes: number[]
): string {
  const attrs = [`Image="${page.page - 1}"`];

  let type = page.type;
  if (type !== null && !COMIC_PAGE_TYPE_SET.has(type)) {
    droppedPageTypes.push(page.page);
    type = null;
  }
  if (type === null && isFirst) type = 'FrontCover';
  if (type !== null) attrs.push(`Type="${escapeAttr(type)}"`);

  if ((page.doublePage ?? page.isWide) === true) attrs.push('DoublePage="true"');

  if (page.bookmark !== null) attrs.push(`Bookmark="${escapeAttr(page.bookmark)}"`);

  return `${INDENT}${INDENT}<Page ${attrs.join(' ')} />`;
}

/** pages が空なら `<Pages />` すら出さず PageCount=0 のみにする（防御） */
function buildPagesBlock(pages: ComicInfoSourcePage[], dropped: ComicInfoDropped): string[] {
  if (pages.length === 0) return [];
  const lines = [`${INDENT}<Pages>`];
  for (const page of pages) {
    lines.push(buildPageLine(page, page.page === 1, dropped.pageTypes));
  }
  lines.push(`${INDENT}</Pages>`);
  return lines;
}

export function buildComicInfoXml(source: ComicInfoSource): ComicInfoBuildResult {
  const dropped: ComicInfoDropped = { creators: [], tags: [], pageTypes: [] };

  const lines: string[] = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<ComicInfo xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">',
    ...buildHeaderLines(source),
    ...buildBibliographicLines(source, dropped),
    ...buildPagesBlock(source.pages, dropped),
    '</ComicInfo>'
  ];

  return { xml: `${lines.join('\n')}\n`, dropped };
}
