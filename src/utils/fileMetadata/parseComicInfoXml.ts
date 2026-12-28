// cbz/zip 同梱の ComicInfo.xml（ComicRack 由来のデファクト標準）を解析する。
// 純関数・DOMParser 使用（jsdom で動作）。

import type { ExtractedCreator, ExtractedMetadata } from './types';
import { mapRole } from './roleMap';

/** ComicInfo で人名が入りうる要素。値はカンマ区切りで複数人を持てる */
const CREATOR_TAGS = ['Writer', 'Penciller', 'Inker', 'Colorist', 'CoverArtist'];

function parseXml(xml: string): Document {
  return new DOMParser().parseFromString(xml, 'application/xml');
}

function text(doc: Document, tag: string): string | undefined {
  const value = doc.getElementsByTagName(tag)[0]?.textContent?.trim();
  return value ? value : undefined;
}

function collectCreators(doc: Document): ExtractedCreator[] {
  const creators: ExtractedCreator[] = [];
  const seen = new Set<string>();
  for (const tag of CREATOR_TAGS) {
    const raw = text(doc, tag);
    if (!raw) continue;
    for (const name of raw.split(',').map((n) => n.trim())) {
      // 同名でも役割が違えば別人。作画系は同じ役割へ写るので Penciller と Inker は1件になる
      const key = `${mapRole('comicinfo', tag)}\0${name}`;
      if (!name || seen.has(key)) continue;
      seen.add(key);
      creators.push({ name, sourceRole: tag });
    }
  }
  return creators;
}

function collectTagNames(doc: Document): string[] {
  const names: string[] = [];
  for (const tag of ['Genre', 'Tags']) {
    const raw = text(doc, tag);
    if (!raw) continue;
    for (const name of raw.split(',').map((n) => n.trim())) {
      if (name && !names.includes(name)) names.push(name);
    }
  }
  return names;
}

/** Year が無ければ日付を作らない（Month/Day だけでは意味を成さないため） */
function buildReleaseDate(doc: Document): string | undefined {
  const year = text(doc, 'Year');
  if (!year) return undefined;
  const pad = (tag: string) => (text(doc, tag) ?? '1').padStart(2, '0');
  return `${year}-${pad('Month')}-${pad('Day')}`;
}

export function parseComicInfoXml(xml: string): ExtractedMetadata | null {
  const doc = parseXml(xml);
  if (doc.getElementsByTagName('ComicInfo').length === 0) return null;

  const series = text(doc, 'Series');
  const number = text(doc, 'Number');
  const volNumber = number != null ? Number(number) : NaN;

  return {
    source: 'comicinfo',
    title: series,
    // Title は話サブタイトルであることが多く、texture-archive は巻単位登録なので既定は Series
    altTitle: text(doc, 'Title'),
    seriesName: series,
    volNumber: Number.isFinite(volNumber) ? volNumber : undefined,
    publisher: text(doc, 'Publisher'),
    releaseDate: buildReleaseDate(doc),
    creators: collectCreators(doc),
    tagNames: collectTagNames(doc)
  };
}
