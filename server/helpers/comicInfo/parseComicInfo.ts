// cbz 同梱の ComicInfo.xml（ComicRack 由来のデファクト標準）から表示制御に使う情報を抽出する。
// 純関数・DOM 非依存（サーバの Node ランタイムには DOMParser が無いため fast-xml-parser を使う）。
import { XMLParser } from 'fast-xml-parser';

/** ComicInfo.xml の <Pages><Page/></Pages> 1件分 */
export type ComicPageInfo = {
  /** 0 始まりのページインデックス（Image 属性そのまま） */
  image: number;
  type: string | null;
  doublePage: boolean;
  bookmark: string | null;
};

export type ComicInfoData = {
  pages: ComicPageInfo[];
  /** <Manga>YesAndRightToLeft</Manga> のときだけ 'rtl'。規格上、左綴じを明示する値は無い */
  direction: 'rtl' | null;
  /** <PageCount>。実際の画像枚数との突き合わせ（整合性検証）に使う */
  pageCount: number | null;
  /** <Notes> のテキスト。要素が無い / 空文字なら null（mdc 製かどうかの判定に使う） */
  notes: string | null;
};

type RawPage = {
  '@_Image'?: unknown;
  '@_Type'?: unknown;
  '@_DoublePage'?: unknown;
  '@_Bookmark'?: unknown;
};

type RawRoot = {
  Manga?: unknown;
  PageCount?: unknown;
  Notes?: unknown;
  Pages?: { Page?: RawPage[] };
};

type RawDoc = { ComicInfo?: unknown };

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  // <Page> が1件のときもオブジェクトでなく配列で受け取る（件数で型が変わるのを防ぐ）
  isArray: (_name, jpath) => jpath === 'ComicInfo.Pages.Page'
});

function attrText(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }
  if (typeof value === 'number') return String(value);
  return null;
}

function attrBool(value: unknown): boolean {
  return attrText(value)?.toLowerCase() === 'true';
}

function toPage(raw: RawPage): ComicPageInfo | null {
  // Number(null) が 0 になるため、属性の有無を先に判定する
  const rawImage = attrText(raw['@_Image']);
  if (rawImage === null) return null;
  const image = Number(rawImage);
  if (!Number.isInteger(image) || image < 0) return null;
  return {
    image,
    type: attrText(raw['@_Type']),
    doublePage: attrBool(raw['@_DoublePage']),
    bookmark: attrText(raw['@_Bookmark'])
  };
}

export function parseComicInfo(xml: string): ComicInfoData | null {
  const doc = parser.parse(xml) as RawDoc;
  if (!('ComicInfo' in doc)) return null;
  // 空要素 <ComicInfo/> は空文字列にパースされるので、オブジェクトの時だけ中身を読む
  const root: RawRoot =
    typeof doc.ComicInfo === 'object' && doc.ComicInfo !== null ? (doc.ComicInfo as RawRoot) : {};

  const pages: ComicPageInfo[] = [];
  for (const raw of root.Pages?.Page ?? []) {
    const page = toPage(raw);
    if (page) pages.push(page);
  }

  const direction = attrText(root.Manga) === 'YesAndRightToLeft' ? 'rtl' : null;

  const rawCount = attrText(root.PageCount);
  const parsedCount = rawCount === null ? NaN : Number(rawCount);
  const pageCount = Number.isInteger(parsedCount) ? parsedCount : null;

  const notes = attrText(root.Notes);

  return { pages, direction, pageCount, notes };
}
