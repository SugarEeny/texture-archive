import { Router } from 'express';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { readAppSettings, writeAppSettings, videoSettingsSchema } from '../../helpers/appSettings';
import { createRequireAdmin } from '../../helpers/auth';

export function createSettingsVideoRouter(dataDir: string) {
  const router = Router();

  router.get(
    '/settings/video',
    asyncHandler(async (_req, res) => {
      const settings = await readAppSettings(dataDir);
      res.json(settings.video);
    })
  );

  router.put(
    '/settings/video',
    // サーバー全体の設定なので変更は admin 限定（GET は表示用に全員可）
    createRequireAdmin(),
    asyncHandler(async (req, res) => {
      const parsed = videoSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, 'Invalid video settings', { issues: parsed.error.issues });
      }
      // read → merge → write は依存関係があるため直列
      const current = await readAppSettings(dataDir);
      await writeAppSettings(dataDir, { ...current, video: parsed.data });
      res.json(parsed.data);
    })
  );

  return router;
}
