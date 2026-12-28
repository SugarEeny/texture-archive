import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { resolveBookmarkAnchor, resolveFileAnchor } from '../../helpers/bookmarkAnchor';
import { requireUserId } from '../../helpers/requestUser';
import { computeTotalPages, isViewableContentType } from '../../helpers/viewerPaging';

// 曲単体（kind='file'）のブックマークを付けられる作品種別（momentAnnotations.ts の音声系と同じ）
const FILE_BOOKMARK_CONTENT_TYPES = ['audio', 'voice'];
const BOOKMARK_KINDS = ['position', 'file'];

type BookmarkRow = {
  id: number;
  kind: string;
  fileIndex: number;
  positionStart: number;
  positionEnd: number | null;
  comment: string | null;
  filePath: string | null;
  fileName: string | null;
  createdAt: Date;
};

function toBookmarkJson(b: BookmarkRow) {
  return {
    id: b.id,
    kind: b.kind,
    fileIndex: b.fileIndex,
    positionStart: b.positionStart,
    positionEnd: b.positionEnd,
    comment: b.comment,
    filePath: b.filePath,
    fileName: b.fileName,
    createdAt: b.createdAt.toISOString()
  };
}

export function createContentsBookmarksRouter(db: PrismaClient, dataDir: string = '') {
  const router = Router();

  router.post(
    '/contents/:id/bookmarks',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (Number.isNaN(id)) throw new HttpError(400, 'Invalid id');

      const userId = requireUserId(req);

      const { page, positionEnd, comment, fileIndex: reqFileIndex, kind: reqKind } = req.body ?? {};
      const kind: string = reqKind ?? 'position';
      if (!BOOKMARK_KINDS.includes(kind)) throw new HttpError(400, 'Invalid kind');
      const isFile = kind === 'file';
      // 曲単体は位置を持たないので page は見ない
      if (!isFile && (typeof page !== 'number' || !Number.isInteger(page) || page < 0)) {
        throw new HttpError(400, 'Invalid page');
      }
      if (isFile) {
        if (positionEnd !== undefined && positionEnd !== null) {
          throw new HttpError(400, 'positionEnd は kind=file では指定できません');
        }
        if (reqFileIndex === undefined || reqFileIndex === null) {
          throw new HttpError(400, 'kind=file には fileIndex が必要です');
        }
      }
      // positionEnd は動画/音声の範囲ブックマーク用（ms）。未指定は点ブックマーク
      if (positionEnd !== undefined && positionEnd !== null) {
        if (!Number.isInteger(positionEnd) || positionEnd < (page as number)) {
          throw new HttpError(400, 'Invalid positionEnd');
        }
      }
      if (comment !== undefined && comment !== null && typeof comment !== 'string') {
        throw new HttpError(400, 'Invalid comment');
      }
      // fileIndex は動画/音声用の明示指定（未指定時はページ指向の resolveBookmarkAnchor を使用）
      if (reqFileIndex !== undefined && reqFileIndex !== null) {
        if (!Number.isInteger(reqFileIndex) || reqFileIndex < 0) {
          throw new HttpError(400, 'Invalid fileIndex');
        }
      }

      const content = await db.content.findUnique({
        where: { id },
        select: {
          id: true,
          deletedAt: true,
          contentTypeId: true,
          path: true,
          contentFiles: { select: { fileIndex: true, fileName: true, length: true } }
        }
      });
      if (!content || content.deletedAt) throw new HttpError(404, 'Content not found');

      // ページで数える作品の page は 1〜総ページ数。外れるとアンカーが空の行になる
      const byPage = !isFile && (reqFileIndex === undefined || reqFileIndex === null);
      if (byPage && isViewableContentType(content.contentTypeId)) {
        if (page < 1 || page > computeTotalPages(content)) throw new HttpError(400, 'Invalid page');
      }

      if (isFile && !FILE_BOOKMARK_CONTENT_TYPES.includes(content.contentTypeId)) {
        throw new HttpError(400, 'kind=file は音声作品専用です');
      }

      // fileIndex 明示時: ファイルアンカーで解決（動画/音声）
      let anchor;
      if (reqFileIndex !== undefined && reqFileIndex !== null) {
        const result = resolveFileAnchor(content, reqFileIndex);
        if (!result) throw new HttpError(400, 'Invalid fileIndex');
        anchor = result;
      } else {
        anchor = await resolveBookmarkAnchor(content, page, dataDir);
      }

      // 同じ曲への曲単体ブックマークは 1 つだけ。2 回目以降は既存行を返す（冪等）
      if (isFile) {
        const existing = await db.contentBookmark.findFirst({
          where: { userId, contentId: id, fileIndex: anchor.fileIndex, kind: 'file' }
        });
        if (existing) {
          res.status(200).json(toBookmarkJson(existing));
          return;
        }
      }

      const bookmark = await db.contentBookmark.create({
        data: {
          userId,
          contentId: id,
          fileIndex: anchor.fileIndex,
          kind,
          positionStart: isFile ? 0 : page,
          positionEnd: isFile ? null : (positionEnd ?? null),
          comment: comment ?? null,
          filePath: anchor.filePath,
          fileName: anchor.fileName
        }
      });

      res.status(201).json(toBookmarkJson(bookmark));
    })
  );

  router.patch(
    '/contents/:id/bookmarks/:bookmarkId',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (Number.isNaN(id)) throw new HttpError(400, 'Invalid id');
      const bookmarkId = parseInt(req.params.bookmarkId as string, 10);
      if (Number.isNaN(bookmarkId)) throw new HttpError(400, 'Invalid bookmarkId');
      const userId = requireUserId(req);

      const { comment, positionEnd } = req.body ?? {};
      if (comment !== undefined && comment !== null && typeof comment !== 'string') {
        throw new HttpError(400, 'Invalid comment');
      }
      // positionEnd は動画/音声の範囲ブックマーク用（ms）。null で点に戻す
      if (
        positionEnd !== undefined &&
        positionEnd !== null &&
        (!Number.isInteger(positionEnd) || positionEnd < 0)
      ) {
        throw new HttpError(400, 'Invalid positionEnd');
      }

      // 他ユーザーのブックマークは存在も伏せて 404（IDOR 防止）
      const bookmark = await db.contentBookmark.findUnique({ where: { id: bookmarkId } });
      if (!bookmark || bookmark.contentId !== id || bookmark.userId !== userId) {
        throw new HttpError(404, 'Bookmark not found');
      }

      // 曲単体は点でも範囲でもない
      if (bookmark.kind === 'file' && positionEnd !== undefined && positionEnd !== null) {
        throw new HttpError(400, 'positionEnd は kind=file では指定できません');
      }

      const data: { comment?: string | null; positionEnd?: number | null } = {};
      if (comment !== undefined) data.comment = comment ?? null;
      if (positionEnd !== undefined) data.positionEnd = positionEnd ?? null;

      const updated = await db.contentBookmark.update({
        where: { id: bookmarkId },
        data
      });

      res.json(toBookmarkJson(updated));
    })
  );

  router.delete(
    '/contents/:id/bookmarks/:bookmarkId',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (Number.isNaN(id)) throw new HttpError(400, 'Invalid id');
      const bookmarkId = parseInt(req.params.bookmarkId as string, 10);
      if (Number.isNaN(bookmarkId)) throw new HttpError(400, 'Invalid bookmarkId');
      const userId = requireUserId(req);

      // 他ユーザーのブックマークは存在も伏せて 404（IDOR 防止）
      const bookmark = await db.contentBookmark.findUnique({ where: { id: bookmarkId } });
      if (!bookmark || bookmark.contentId !== id || bookmark.userId !== userId) {
        throw new HttpError(404, 'Bookmark not found');
      }

      await db.contentBookmark.delete({ where: { id: bookmarkId } });
      res.json({ success: true });
    })
  );

  return router;
}
