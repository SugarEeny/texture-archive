import { Router } from 'express';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { requireScope } from '../middleware/accessScope';
import { findUrlMatches } from '../helpers/contentRelations/findUrlMatches';

/** 関連付けで URL を入力した時に、その URL の作品がすでに登録されていないかを教える */
export function createRelationUrlMatchesRouter(db: PrismaClient) {
  const router = Router();

  router.get(
    '/relation-url-matches',
    asyncHandler(async (req, res) => {
      const url = typeof req.query.url === 'string' ? req.query.url : '';
      res.json({ matches: await findUrlMatches(db, url, requireScope(req)) });
    })
  );

  return router;
}
