import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';

export function createContentsPageMetasRouter(db: PrismaClient) {
  const router = Router();

  router.get(
    '/contents/:id/page-metas',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (Number.isNaN(id)) throw new HttpError(400, 'Invalid id');

      const content = await db.content.findUnique({ where: { id } });
      if (!content) throw new HttpError(404, 'Content not found');

      const rows = await db.imageMeta.findMany({
        where: { contentId: id },
        orderBy: [{ fileIndex: 'asc' }, { entryIndex: 'asc' }],
        select: {
          fileIndex: true,
          entryIndex: true,
          width: true,
          height: true,
          filePath: true,
          fileName: true
        }
      });

      // ページ番号は resolvePageLocation と同じ対応で行から求める（並び順で振らない）。
      // 描画できない psd など ImageMeta の欠けたページがあっても、後ろの番号をずらさないため
      const metas = rows.map((r) => ({
        page: (r.entryIndex ?? r.fileIndex) + 1,
        width: r.width,
        height: r.height,
        filePath: r.filePath,
        fileName: r.fileName
      }));

      res.json({ metas });
    })
  );

  return router;
}
