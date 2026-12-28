import { Router } from 'express';
import type { PrismaClient } from '../helpers/prismaClient';
import { mapPlatformToResponse } from '../helpers/platformUtils';
import { asyncHandler } from '../helpers/asyncHandler';

export function createMasterDataRouter(db: PrismaClient) {
  const router = Router();

  router.get(
    '/master-data',
    asyncHandler(async (_req, res) => {
      // 相互に独立した findMany を並列実行する
      const [
        contentTypes,
        archiveTypes,
        archiveTypeAssignments,
        maturityRatings,
        creatorTypes,
        stores,
        creators
      ] = await Promise.all([
        db.contentType.findMany(),
        db.archiveType.findMany(),
        db.archiveTypeAssignment.findMany(),
        db.maturityRating.findMany(),
        db.creatorType.findMany(),
        db.platform.findMany({ orderBy: { name: 'asc' } }),
        // 同名別人を畳まない（名前で distinct すると作者選択で 1 人しか選べなくなる）。
        // 見分けるために区別用テキストも返す
        db.creator.findMany({
          select: { id: true, name: true, distinguishingText: true },
          orderBy: [{ name: 'asc' }, { id: 'asc' }]
        })
      ]);

      res.json({
        contentTypes,
        archiveTypes,
        archiveTypeAssignments,
        maturityRatings,
        creatorTypes,
        platforms: stores.map(mapPlatformToResponse),
        creatorsWithId: creators
      });
    })
  );

  return router;
}
