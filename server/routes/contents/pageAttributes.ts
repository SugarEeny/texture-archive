import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { resolvePageAnchor } from '../../helpers/bookmarkAnchor';
import {
  isViewableContentType,
  computeTotalPages,
  resolvePageLocation
} from '../../helpers/viewerPaging';
import { buildPageMap, pageMapKey } from '../../helpers/pageMap';
import { pageAttributeInputSchema, type PageAttribute } from './pageAttributesSchema';

const CONTENT_SELECT = {
  id: true,
  deletedAt: true,
  contentTypeId: true,
  path: true,
  contentFiles: { select: { fileIndex: true, fileName: true, length: true } }
} as const;

const ALL_DEFAULT: Omit<PageAttribute, 'page'> = { type: null, doublePage: null, bookmark: null };

export function createContentsPageAttributesRouter(db: PrismaClient, dataDir: string = '') {
  const router = Router();

  router.get(
    '/contents/:id/page-attributes',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (Number.isNaN(id)) throw new HttpError(400, 'Invalid id');

      const content = await db.content.findUnique({ where: { id }, select: CONTENT_SELECT });
      if (!content || content.deletedAt) throw new HttpError(404, 'Content not found');
      // 対象外の種別は 400 でなく空で返す。ビューアーは種別が分かる前に先読みする（viewerPrefetch）ので、
      // 400 だと動画を開くたびにコンソールへエラーが出る。書き込み（PUT）は従来どおり 400 で拒む
      if (!isViewableContentType(content.contentTypeId)) {
        res.json({ attributes: [] });
        return;
      }

      const rows = await db.contentPageAttribute.findMany({ where: { contentId: id } });
      if (rows.length === 0) {
        res.json({ attributes: [] });
        return;
      }

      const totalPages = computeTotalPages(content);
      const pageMap = buildPageMap(content, totalPages, dataDir);

      const attributes: PageAttribute[] = [];
      for (const row of rows) {
        const page = pageMap.get(pageMapKey(row.fileIndex, row.entryIndex));
        if (page === undefined) continue; // ページ番号に解決できない行は返さない
        attributes.push({
          page,
          type: row.type as PageAttribute['type'],
          doublePage: row.doublePage,
          bookmark: row.bookmark
        });
      }
      attributes.sort((a, b) => a.page - b.page);

      res.json({ attributes });
    })
  );

  router.put(
    '/contents/:id/page-attributes/:page',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (Number.isNaN(id)) throw new HttpError(400, 'Invalid id');
      const page = parseInt(req.params.page as string, 10);
      if (Number.isNaN(page) || page < 1) throw new HttpError(400, 'Invalid page');

      const content = await db.content.findUnique({ where: { id }, select: CONTENT_SELECT });
      if (!content || content.deletedAt) throw new HttpError(404, 'Content not found');
      if (!isViewableContentType(content.contentTypeId)) {
        throw new HttpError(400, 'この作品形式はページ属性に対応していません');
      }

      const totalPages = computeTotalPages(content);
      if (page > totalPages) throw new HttpError(400, `ページ ${page} は範囲外です`);

      const parsed = pageAttributeInputSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new HttpError(400, parsed.error.issues[0]?.message ?? '入力内容に不備があります');
      }
      const input = parsed.data;

      const anchor = await resolvePageAnchor(content, page, dataDir);

      // entryIndex は anchor から逆算（resolvePageLocation 経由。page-annotations.ts と同じ）
      let entryIndex: number | null = null;
      try {
        entryIndex = resolvePageLocation(content, page, dataDir).entryIndex;
      } catch {
        // ベストエフォート
      }

      // SQLite は NULL の unique 制約を「別値」として扱うため手動 upsert
      const existing = await db.contentPageAttribute.findFirst({
        where: { contentId: id, fileIndex: anchor.fileIndex, entryIndex }
      });

      const nextType: PageAttribute['type'] =
        'type' in input
          ? (input.type ?? null)
          : ((existing?.type as PageAttribute['type']) ?? null);
      const nextDoublePage =
        'doublePage' in input ? (input.doublePage ?? null) : (existing?.doublePage ?? null);
      const nextBookmark =
        'bookmark' in input ? (input.bookmark ?? null) : (existing?.bookmark ?? null);

      const isAllDefault = nextType === null && nextDoublePage === null && nextBookmark === null;

      if (isAllDefault) {
        if (existing) {
          await db.contentPageAttribute.delete({ where: { id: existing.id } });
        }
        res.json({ page, ...ALL_DEFAULT });
        return;
      }

      const data = {
        type: nextType,
        doublePage: nextDoublePage,
        bookmark: nextBookmark,
        filePath: anchor.filePath,
        fileName: anchor.fileName
      };

      const row = existing
        ? await db.contentPageAttribute.update({ where: { id: existing.id }, data })
        : await db.contentPageAttribute.create({
            data: { contentId: id, fileIndex: anchor.fileIndex, entryIndex, ...data }
          });

      res.json({
        page,
        type: row.type as PageAttribute['type'],
        doublePage: row.doublePage,
        bookmark: row.bookmark
      });
    })
  );

  return router;
}
