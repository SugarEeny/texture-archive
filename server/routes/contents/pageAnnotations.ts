import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { assignmentVisibleWhere } from '../../helpers/tagScope';
import { requireScope } from '../../middleware/accessScope';
import { resolvePageAnchor } from '../../helpers/bookmarkAnchor';
import {
  isViewableContentType,
  computeTotalPages,
  resolvePageLocation
} from '../../helpers/viewerPaging';
import { buildPageMap, pageMapKey } from '../../helpers/pageMap';
import { syncAnnotationTags } from '../../helpers/syncAssignments';

type TagInput = { id?: number | null; name?: string };

function validateScore(score: unknown): number | null {
  if (score === null || score === undefined) return null;
  if (typeof score !== 'number' || !Number.isInteger(score) || score < 0 || score > 5) {
    throw new HttpError(400, 'score は 0〜5 の整数または null で指定してください');
  }
  return score;
}

const CONTENT_SELECT = {
  id: true,
  deletedAt: true,
  contentTypeId: true,
  path: true,
  contentFiles: { select: { fileIndex: true, fileName: true, length: true } }
} as const;

export function createContentsPageAnnotationsRouter(db: PrismaClient, dataDir: string = '') {
  const router = Router();

  router.get(
    '/contents/:id/page-annotations',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (Number.isNaN(id)) throw new HttpError(400, 'Invalid id');

      const content = await db.content.findUnique({
        where: { id },
        select: CONTENT_SELECT
      });
      if (!content || content.deletedAt) throw new HttpError(404, 'Content not found');
      if (!isViewableContentType(content.contentTypeId)) {
        throw new HttpError(400, 'この作品形式はページ注釈に対応していません');
      }

      const annotations = await db.contentAnnotation.findMany({
        where: { contentId: id },
        // R18 タグを見られない人には注釈のタグも返さない
        include: {
          tags: { where: assignmentVisibleWhere(requireScope(req)), include: { tag: true } }
        }
      });

      if (annotations.length === 0) {
        res.json([]);
        return;
      }

      const totalPages = computeTotalPages(content);
      const pageMap = buildPageMap(content, totalPages, dataDir);

      const result = annotations.map((ann) => {
        const key = pageMapKey(ann.fileIndex, ann.entryIndex);
        return {
          page: pageMap.get(key) ?? null,
          score: ann.score,
          tags: ann.tags.map((t) => ({ id: t.tag.id, title: t.tag.title }))
        };
      });

      res.json(result);
    })
  );

  router.put(
    '/contents/:id/page-annotations/:page',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (Number.isNaN(id)) throw new HttpError(400, 'Invalid id');
      const page = parseInt(req.params.page as string, 10);
      if (Number.isNaN(page) || page < 1) throw new HttpError(400, 'Invalid page');

      const { score: rawScore, tags: rawTags } = req.body ?? {};
      const score = validateScore(rawScore);
      const tags: TagInput[] = Array.isArray(rawTags) ? rawTags : [];

      const content = await db.content.findUnique({
        where: { id },
        select: CONTENT_SELECT
      });
      if (!content || content.deletedAt) throw new HttpError(404, 'Content not found');
      if (!isViewableContentType(content.contentTypeId)) {
        throw new HttpError(400, 'この作品形式はページ注釈に対応していません');
      }

      const totalPages = computeTotalPages(content);
      if (page > totalPages) throw new HttpError(400, `ページ ${page} は範囲外です`);

      const anchor = await resolvePageAnchor(content, page, dataDir);

      // entryIndex は anchor から逆算（resolvePageLocation 経由）
      let entryIndex: number | null = null;
      try {
        const loc = resolvePageLocation(content, page, dataDir);
        entryIndex = loc.entryIndex;
      } catch {
        // ベストエフォート
      }

      const isEmpty = score === null && tags.length === 0;

      // SQLite は NULL の unique 制約を「別値」として扱うため手動 upsert
      const existing = await db.contentAnnotation.findFirst({
        where: { contentId: id, fileIndex: anchor.fileIndex, entryIndex }
      });

      if (isEmpty) {
        if (existing) {
          await db.contentAnnotation.delete({ where: { id: existing.id } });
        }
        res.json({ page, score: null, tags: [] });
        return;
      }

      let ann;
      if (existing) {
        ann = await db.contentAnnotation.update({
          where: { id: existing.id },
          data: {
            score,
            filePath: anchor.filePath,
            fileName: anchor.fileName
          }
        });
      } else {
        ann = await db.contentAnnotation.create({
          data: {
            contentId: id,
            fileIndex: anchor.fileIndex,
            entryIndex,
            score,
            filePath: anchor.filePath,
            fileName: anchor.fileName
          }
        });
      }

      await syncAnnotationTags(ann.id, tags, db);

      const updatedTags = await db.contentAnnotationTag.findMany({
        where: { annotationId: ann.id },
        include: { tag: true }
      });

      res.json({
        page,
        score: ann.score,
        tags: updatedTags.map((t) => ({ id: t.tag.id, title: t.tag.title }))
      });
    })
  );

  return router;
}
