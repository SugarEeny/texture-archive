// ComicInfo.xml の一括書き込み。
//
// **`/contents/` 配下に置かない。** server/index.ts が `/api/contents/:id` に単品ガードを
// 貼っているため `:id='comic-info'` として捕まってしまう（`server/routes/duplicates.ts` と
// 同じ理由）。
//
// 数百件の cbz を実際に書き換える重い保守作業なので、GET（件数取得）も含め admin 限定にする
// （`duplicates/backfill` と同様、contents:write のキーで撃たせない。閲覧専用ユーザーが
// 見て得るものも無い）。
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../helpers/asyncHandler';
import { createRequireAdmin } from '../helpers/auth';
import { HttpError } from '../helpers/HttpError';
import type { PrismaClient } from '../helpers/prismaClient';
import type { BackgroundTaskRegistry } from '../helpers/backgroundTasks/taskRegistry';
import {
  countBulkWriteTargets,
  loadBulkWriteCandidates,
  selectBulkWriteTargets
} from '../helpers/comicInfo/bulkWriteTargets';
import {
  BULK_WRITE_STEP_COSTS,
  COMIC_INFO_BULK_WRITE_LABEL,
  COMIC_INFO_BULK_WRITE_TASK_ID,
  runComicInfoBulkWrite
} from '../helpers/comicInfo/runComicInfoBulkWrite';
import { applyComicInfoWrite } from '../helpers/comicInfo/applyComicInfoWrite';

/** GET の「候補 N 件」欄に添える見本。多すぎても読まれないので少数に絞る */
const SAMPLE_TITLES_LIMIT = 5;

const bodySchema = z
  .object({
    mode: z.enum(['pending', 'all']),
    overwriteForeign: z.boolean(),
    limit: z.number().int().positive().optional()
  })
  .strict();

export function createComicInfoBulkWriteRouter(
  db: PrismaClient,
  dataDir: string,
  registry: BackgroundTaskRegistry
): Router {
  const router = Router();
  router.use('/comic-info/bulk-write', createRequireAdmin());

  router.get(
    '/comic-info/bulk-write',
    asyncHandler(async (_req, res) => {
      const candidates = await loadBulkWriteCandidates(db);
      const counts = countBulkWriteTargets(candidates);
      const sampleTitles = selectBulkWriteTargets(candidates, { mode: 'pending' })
        .slice(0, SAMPLE_TITLES_LIMIT)
        .map((t) => t.title);
      res.json({ ...counts, sampleTitles });
    })
  );

  router.post(
    '/comic-info/bulk-write',
    asyncHandler(async (req, res) => {
      const parsed = bodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, '入力が不正です', { issues: parsed.error.issues });
      }
      const { mode, overwriteForeign, limit } = parsed.data;

      const targets = selectBulkWriteTargets(await loadBulkWriteCandidates(db), { mode, limit });

      // 同じ種類が走っていれば registry が 409 を投げる
      const task = registry.start(
        {
          id: COMIC_INFO_BULK_WRITE_TASK_ID,
          label: COMIC_INFO_BULK_WRITE_LABEL,
          costs: BULK_WRITE_STEP_COSTS
        },
        (ctx) =>
          runComicInfoBulkWrite(ctx, targets, (target) =>
            applyComicInfoWrite(db, target.id, dataDir, {
              overwriteForeign,
              skipIfUpToDate: true
            })
          )
      );

      // 待たせない。進捗は /background-tasks で取る
      res.status(202).json({ task });
    })
  );

  return router;
}
