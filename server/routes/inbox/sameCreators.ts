import type { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { SEPARATE_CREATORS_LIMIT } from '../../helpers/inbox/accounts/sameCreatorDtoTypes';
import { loadSameCreators, setCreatorsSeparate } from '../../helpers/inbox/accounts/sameCreators';
import type { PrismaClient } from '../../helpers/prismaClient';

/**
 * 同じ人のはずなのに、別々のクリエイターになっている組（`apiScopeRules/inboxRules.ts`）。
 * 統合そのものは `POST /creators/merge` で行う。
 *
 * - `GET /inbox/creators/same`: まだ決めていない組と、「別の人」と決めた組。何も書かない
 * - `POST /inbox/creators/separate`: 「別の人」と決める / 取り消す
 */
const separateSchema = z
  .object({
    creatorIds: z
      .array(z.number().int().positive())
      .max(SEPARATE_CREATORS_LIMIT)
      .refine((ids) => new Set(ids).size >= 2),
    separate: z.boolean()
  })
  .strict();

export function registerSameCreatorRoutes(router: Router, db: PrismaClient) {
  router.get(
    '/inbox/creators/same',
    asyncHandler(async (_req, res) => {
      res.json(await loadSameCreators(db));
    })
  );

  router.post(
    '/inbox/creators/separate',
    asyncHandler(async (req, res) => {
      const parsed = separateSchema.safeParse(req.body);
      if (!parsed.success) throw new HttpError(400, '指定が正しくありません');
      if (!(await setCreatorsSeparate(db, parsed.data))) {
        throw new HttpError(404, 'クリエイターが見つかりません');
      }
      res.json({ success: true });
    })
  );
}
