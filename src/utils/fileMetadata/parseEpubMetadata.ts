// epub の OPF から Dublin Core メタデータを取り出す。純関数・DOMParser 使用（jsdom で動作）。
// spine / 画像の解析は既存の parseOpf が担当しており、こちらは作品情報のみを見る。

import type { ExtractedCreator, ExtractedMetadata } from './types';

const DC_NS = 'http://purl.org/dc/elements/1.1/';
const OPF_NS = 'http://www.idpf.org/2007/opf';

function parseXml(xml: string): Document {
  return new DOMParser().parseFromString(xml, 'application/xml');
}

function dcElements(doc: Document, name: string): Element[] {
  return Array.from(doc.getElementsByTagNameNS(DC_NS, name));
}

function dcText(doc: Document, name: string): string | undefined {
  const value = dcElements(doc, name)[0]?.textContent?.trim();
  return value ? value : undefined;
}

function metaElements(doc: Document): Element[] {
  return Array.from(doc.getElementsByTagName('meta'));
}

/** EPUB3 は `<meta refines="#id" property="...">` で属性を後付けする（id → 値） */
function refinedValues(doc: Document, property: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const meta of metaElements(doc)) {
    if (meta.getAttribute('property') !== property) continue;
    const refines = meta.getAttribute('refines');
    const value = meta.textContent?.trim();
    if (refines?.startsWith('#') && value) values.set(refines.slice(1), value);
  }
  return values;
}

function collectCreators(doc: Document): ExtractedCreator[] {
  const roles = refinedValues(doc, 'role');
  const creators: ExtractedCreator[] = [];
  for (const el of dcElements(doc, 'creator')) {
    const name = el.textContent?.trim();
    if (!name) continue;
    const id = el.getAttribute('id');
    const sourceRole = el.getAttributeNS(OPF_NS, 'role') ?? (id ? roles.get(id) : null) ?? '';
    creators.push({ name, sourceRole });
  }
  return creators;
}

function collectTagNames(doc: Document): string[] {
  const names: string[] = [];
  for (const el of dcElements(doc, 'subject')) {
    const name = el.textContent?.trim();
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

/** dc:date は日時付き・年のみなど揺れが大きいので YYYY / YYYY-MM-DD だけを受ける */
function normalizeDcDate(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const full = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (full) return `${full[1]}-${full[2]}-${full[3]}`;
  const yearOnly = /^(\d{4})$/.exec(raw.trim());
  return yearOnly ? `${yearOnly[1]}-01-01` : undefined;
}

function collection(doc: Document): { seriesName?: string; volNumber?: number } {
  const positions = refinedValues(doc, 'group-position');
  for (const meta of metaElements(doc)) {
    if (meta.getAttribute('property') !== 'belongs-to-collection') continue;
    const seriesName = meta.textContent?.trim();
    if (!seriesName) continue;
    const id = meta.getAttribute('id');
    const position = Number(id ? positions.get(id) : NaN);
    return { seriesName, volNumber: Number.isFinite(position) ? position : undefined };
  }
  return {};
}

export function parseEpubMetadata(opfXml: string): ExtractedMetadata | null {
  const doc = parseXml(opfXml);
  if (doc.getElementsByTagNameNS(OPF_NS, 'package').length === 0) return null;

  return {
    source: 'epub',
    title: dcText(doc, 'title'),
    creators: collectCreators(doc),
    tagNames: collectTagNames(doc),
    publisher: dcText(doc, 'publisher'),
    releaseDate: normalizeDcDate(dcText(doc, 'date')),
    ...collection(doc)
  };
}
