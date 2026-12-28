/**
 * ComicInfo.xml 書き出し（buildComicInfoXml）の入力 ComicInfoSource を DB から集めるローダ。
 * 対象判定（種別 / 複数ファイル / 0ページ）→ 独立クエリを Promise.all → ページ単位の合成、の順。
 */
import type { PrismaClient } from '../prismaClient';
import { isPdfBackedContent, computeTotalPages, resolvePageLocation } from '../viewerPaging';
import { readComicInfoExisting } from './comicInfoReader';
import type { ComicInfoSource, ComicInfoSourcePage, ComicInfoExisting } from './comicInfoSource';

export type LoadComicInfoSourceResult =
  | {
      ok: true;
      source: ComicInfoSource;
      existing: ComicInfoExisting;
      writtenHash: string | null;
      writtenAt: Date | null;
    }
  | { ok: false; reason: 'unsupported' | 'multi-file' | 'no-pages' };

/** ComicInfo を持ちうるのは cbz を1つ持つ manga / cg だけ（ビューアと同じ前提） */
const SUPPORTED_CONTENT_TYPES = new Set(['manga', 'cg']);

/** usePageMetas.ts / pageMetas.ts の WIDE_THRESHOLD と同じ値（幅高比 >= 1.0 を見開きらしいと判定） */
const WIDE_THRESHOLD = 1.0;

const CONTENT_SELECT = {
  title: true,
  volNumber: true,
  releaseDate: true,
  url: true,
  maturityRatingId: true,
  contentTypeId: true,
  readingDirection: true,
  path: true,
  deletedAt: true,
  comicInfoWrittenHash: true,
  comicInfoWrittenAt: true,
  series: { select: { title: true } },
  contentPurchase: { select: { publisher: { select: { name: true } } } },
  contentFiles: { select: { fileIndex: true, fileName: true, length: true } }
} as const;

/**
 * 語彙外の値（手で入った文字列等）は null に落とす。
 * `formatContentDetail.ts` の `toReadingDirection` と同じ規則だが非 export のため、
 * 3行だけの複製として持つ（担当ファイル範囲の都合で共通化はしない）。
 */
function toReadingDirection(value: string | null): 'rtl' | 'ltr' | null {
  return value === 'rtl' || value === 'ltr' ? value : null;
}

function makeKey(fileIndex: number, entryIndex: number | null): string {
  return `${fileIndex}:${entryIndex ?? 'null'}`;
}

/** width/height が無ければ判定できない（null）。0 除算防止で height<=0 も null に落とす */
function computeIsWide(width: number | null, height: number | null): boolean | null {
  if (width === null || height === null || height <= 0) return null;
  return width / height >= WIDE_THRESHOLD;
}

type PageLocationLike = Parameters<typeof resolvePageLocation>[0];

/** ページ番号 → (fileIndex, entryIndex) の対応（`pageAttributes.ts` の buildPageMap と同じ流儀） */
function buildLocationByPage(
  content: PageLocationLike,
  totalPages: number,
  dataDir: string
): Map<number, { fileIndex: number; entryIndex: number | null }> {
  const map = new Map<number, { fileIndex: number; entryIndex: number | null }>();
  for (let page = 1; page <= totalPages; page++) {
    try {
      const loc = resolvePageLocation(content, page, dataDir);
      map.set(page, { fileIndex: loc.fileIndex, entryIndex: loc.entryIndex });
    } catch {
      // ページ解決失敗はスキップ（縮退）
    }
  }
  return map;
}

type AttributeRow = { fileIndex: number; entryIndex: number | null } & Pick<
  ComicInfoSourcePage,
  'type' | 'doublePage' | 'bookmark'
>;
type ImageMetaRow = {
  fileIndex: number;
  entryIndex: number | null;
  width: number | null;
  height: number | null;
};

/** ページ属性行 / ImageMeta 行を (fileIndex, entryIndex) キーの Map で1回だけ引けるようにする */
function buildPages(
  totalPages: number,
  locationByPage: Map<number, { fileIndex: number; entryIndex: number | null }>,
  attributeRows: AttributeRow[],
  imageMetaRows: ImageMetaRow[]
): ComicInfoSourcePage[] {
  const attrByKey = new Map<string, AttributeRow>();
  for (const row of attributeRows) attrByKey.set(makeKey(row.fileIndex, row.entryIndex), row);

  const metaByKey = new Map<string, ImageMetaRow>();
  for (const row of imageMetaRows) metaByKey.set(makeKey(row.fileIndex, row.entryIndex), row);

  const pages: ComicInfoSourcePage[] = [];
  for (let page = 1; page <= totalPages; page++) {
    const loc = locationByPage.get(page);
    const key = loc ? makeKey(loc.fileIndex, loc.entryIndex) : null;
    const attr = key ? attrByKey.get(key) : undefined;
    const meta = key ? metaByKey.get(key) : undefined;
    pages.push({
      page,
      type: attr?.type ?? null,
      doublePage: attr?.doublePage ?? null,
      bookmark: attr?.bookmark ?? null,
      isWide: meta ? computeIsWide(meta.width, meta.height) : null
    });
  }
  return pages;
}

export async function loadComicInfoSource(
  db: PrismaClient,
  contentId: number,
  dataDir: string
): Promise<LoadComicInfoSourceResult | null> {
  // 4つとも contentId だけに依存する独立クエリなので Promise.all で並列化する。
  // content が対象外と判明した場合、他の結果は使わず捨てる（依存が無い分の割り切り）。
  const [content, creatorAssignments, tagAssignments, attributeRows, imageMetaRows] =
    await Promise.all([
      db.content.findUnique({ where: { id: contentId }, select: CONTENT_SELECT }),
      db.contentCreatorAssignment.findMany({
        where: { contentId },
        include: { creator: { select: { name: true } } },
        orderBy: [{ creatorTypeId: 'asc' }, { creatorId: 'asc' }]
      }),
      db.contentTagAssignment.findMany({
        where: { contentId },
        include: { tag: { select: { title: true } } },
        orderBy: { tagId: 'asc' }
      }),
      db.contentPageAttribute.findMany({ where: { contentId } }),
      db.imageMeta.findMany({
        where: { contentId },
        select: { fileIndex: true, entryIndex: true, width: true, height: true }
      })
    ]);

  if (!content || content.deletedAt) return null;

  if (
    !SUPPORTED_CONTENT_TYPES.has(content.contentTypeId) ||
    !content.path ||
    isPdfBackedContent(content)
  ) {
    return { ok: false, reason: 'unsupported' };
  }
  if (content.contentFiles.length !== 1) return { ok: false, reason: 'multi-file' };

  const totalPages = computeTotalPages(content);
  if (totalPages === 0) return { ok: false, reason: 'no-pages' };

  const locationByPage = buildLocationByPage(content, totalPages, dataDir);
  const pages = buildPages(totalPages, locationByPage, attributeRows, imageMetaRows);

  const source: ComicInfoSource = {
    title: content.title,
    seriesTitle: content.series?.title ?? null,
    volNumber: content.volNumber ?? null,
    releaseDate: content.releaseDate ?? null,
    url: content.url ?? null,
    publisherName: content.contentPurchase?.publisher?.name ?? null,
    maturityRatingId: content.maturityRatingId ?? null,
    contentTypeId: content.contentTypeId,
    readingDirection: toReadingDirection(content.readingDirection),
    creators: creatorAssignments.map((a) => ({
      name: a.creator.name,
      creatorTypeId: a.creatorTypeId
    })),
    tagNames: tagAssignments.map((a) => a.tag.title),
    pages
  };

  const absolutePath = resolvePageLocation(content, 1, dataDir).absolutePath;
  const existing = await readComicInfoExisting(absolutePath);

  return {
    ok: true,
    source,
    existing,
    writtenHash: content.comicInfoWrittenHash,
    writtenAt: content.comicInfoWrittenAt
  };
}
