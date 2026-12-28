import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { readAppSettings, writeAppSettings, completionListSchema } from '../../helpers/appSettings';
import { createRequireAdmin } from '../../helpers/auth';

const completionListsBodySchema = z.array(completionListSchema);

export function createSettingsCompletionListsRouter(dataDir: string) {
  const router = Router();

  router.get(
    '/settings/completion-lists',
    asyncHandler(async (_req, res) => {
      const settings = await readAppSettings(dataDir);
      res.json(settings.completionLists);
    })
  );

  router.put(
    '/settings/completion-lists',
    // サーバー全体の設定なので変更は admin 限定（GET は表示用に全員可）
    createRequireAdmin(),
    asyncHandler(async (req, res) => {
      const parsed = completionListsBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, 'Invalid completion lists', { issues: parsed.error.issues });
      }
      // read → merge → write は依存関係があるため直列
      const current = await readAppSettings(dataDir);
      await writeAppSettings(dataDir, { ...current, completionLists: parsed.data });
      res.json(parsed.data);
    })
  );

  return router;
}
