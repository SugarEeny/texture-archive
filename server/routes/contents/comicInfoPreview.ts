// DB → ComicInfo.xml 書き出しのプレビュー専用ルート。既存の `comicInfo.ts`（cbz 読み取り）には
// 相乗りしない（Phase 3 で書き込みが増えると 400 行の上限に近づくため別ファイルに分けてある）。
import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { canSeeAdultTags } from '../../helpers/tagScope';
import { requireScope } from '../../middleware/accessScope';
import { loadComicInfoSource } from '../../helpers/comicInfo/loadComicInfoSource';
import { buildComicInfoXml } from '../../helpers/comicInfo/buildComicInfoXml';
import { hashComicInfoXml } from '../../helpers/comicInfo/comicInfoHash';
import type { ComicInfoDropped, ComicInfoExisting } from '../../helpers/comicInfo/comicInfoSource';

type ComicInfoPreviewReason = 'unsupported' | 'multi-file' | 'no-pages';

/** フロントの型は `src/types/comicInfo.ts` の `ComicInfoPreviewResponse` と揃える */
type ComicInfoPreviewPayload = {
  xml: string | null;
  reason: ComicInfoPreviewReason | null;
  dropped: ComicInfoDropped;
  existing: ComicInfoExisting;
  currentHash: string | null;
  writtenHash: string | null;
  writtenAt: string | null;
};

const EMPTY_DROPPED: ComicInfoDropped = { creators: [], tags: [], pageTypes: [] };

export function createContentsComicInfoPreviewRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.get(
    '/contents/:id/comic-info/preview',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (Number.isNaN(id)) throw new HttpError(400, 'Invalid id');

      // タグを落とすと currentHash が実際の書き込みとずれるので、見えない人にはプレビューごと出さない
      if (!canSeeAdultTags(requireScope(req))) throw new HttpError(404, 'Content not found');

      const result = await loadComicInfoSource(db, id, dataDir);
      if (!result) throw new HttpError(404, 'Content not found');

      if (!result.ok) {
        const payload: ComicInfoPreviewPayload = {
          xml: null,
          reason: result.reason,
          dropped: EMPTY_DROPPED,
          existing: 'none',
          currentHash: null,
          writtenHash: null,
          writtenAt: null
        };
        res.json(payload);
        return;
      }

      const { xml, dropped } = buildComicInfoXml(result.source);
      const payload: ComicInfoPreviewPayload = {
        xml,
        reason: null,
        dropped,
        existing: result.existing,
        currentHash: hashComicInfoXml(xml),
        writtenHash: result.writtenHash,
        writtenAt: result.writtenAt ? result.writtenAt.toISOString() : null
      };
      res.json(payload);
    })
  );

  return router;
}
