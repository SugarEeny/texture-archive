import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import {
  resolvePageLocation,
  computeTotalPages,
  isPdfBackedContent
} from '../../helpers/viewerPaging';
import { readComicInfo } from '../../helpers/comicInfo/comicInfoReader';
import type { ComicInfoData } from '../../helpers/comicInfo/parseComicInfo';

/** ComicInfo を持ちうるのは cbz を1つ持つ manga / cg だけ */
const COMIC_INFO_CONTENT_TYPES = ['manga', 'cg'];

/** レスポンスの comicInfo 部分（クライアントの ComicInfoResponse は { comicInfo, reason } の方） */
type ComicInfoPayload = {
  direction: 'rtl' | null;
  pages: Array<{ page: number; type: string | null; doublePage: boolean }>;
  toc: Array<{ page: number; title: string }>;
};

/** ComicInfo の Image（0 始まり）をビューアーのページ番号（1 始まり）へ揃えて返す */
function toPayload(data: ComicInfoData): ComicInfoPayload {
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

export function createContentsComicInfoRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.get(
    '/contents/:id/comic-info',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (Number.isNaN(id)) throw new HttpError(400, 'Invalid id');

      const content = await db.content.findUnique({
        where: { id },
        select: {
          contentTypeId: true,
          path: true,
          deletedAt: true,
          contentFiles: {
            select: { fileIndex: true, fileName: true, length: true },
            orderBy: { fileIndex: 'asc' }
          }
        }
      });
      if (!content || content.deletedAt) throw new HttpError(404, 'Content not found');

      // PDF backed は cbz ではないので、zip として開こうとする前に弾く
      if (
        !COMIC_INFO_CONTENT_TYPES.includes(content.contentTypeId) ||
        !content.path ||
        isPdfBackedContent(content)
      ) {
        res.json({ comicInfo: null, reason: 'unsupported' });
        return;
      }

      // 読むのは 1 ページ目が属する cbz（manga/cg では contentFiles[0]）だけ。
      // 複数 cbz を持つ作品では totalPages が全ファイルの合計にならないため
      // 整合性検証が必ず落ち、ComicInfo は不採用になる（安全側への縮退）。
      const totalPages = computeTotalPages(content);
      let absolutePath: string;
      try {
        absolutePath = resolvePageLocation(content, 1, dataDir).absolutePath;
      } catch {
        // cbz が未配置 / ページ0 のコンテンツ
        res.json({ comicInfo: null, reason: 'unsupported' });
        return;
      }

      const result = await readComicInfo(absolutePath, totalPages);
      if (!result.ok) {
        res.json({ comicInfo: null, reason: result.reason });
        return;
      }

      res.json({ comicInfo: toPayload(result.data), reason: null });
    })
  );

  return router;
}
