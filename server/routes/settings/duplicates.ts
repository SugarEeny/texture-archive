import { Router } from 'express';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import {
  readAppSettings,
  writeAppSettings,
  duplicatesSettingsSchema
} from '../../helpers/appSettings';
import { createRequireAdmin } from '../../helpers/auth';

/**
 * 重複検出の設定（`data/settings.json` の duplicates）。
 *
 * 取り込み時に指紋を計算するかどうかはサーバー全体の取り込み動作なので、
 * settings/video.ts と同形で **GET は表示用に全員可 / PUT は admin 限定**。
 */
export function createSettingsDuplicatesRouter(dataDir: string) {
  const router = Router();

  router.get(
    '/settings/duplicates',
    asyncHandler(async (_req, res) => {
      const settings = await readAppSettings(dataDir);
      res.json(settings.duplicates);
    })
  );

  router.put(
    '/settings/duplicates',
    // サーバー全体の設定なので変更は admin 限定（GET は表示用に全員可）
    createRequireAdmin(),
    asyncHandler(async (req, res) => {
      // .strict(): 効かないキーを黙って受けて「設定したのに変わらない」を作らない
      const parsed = duplicatesSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, 'Invalid duplicates settings', { issues: parsed.error.issues });
      }
      // read → merge → write は依存関係があるため直列
      const current = await readAppSettings(dataDir);
      await writeAppSettings(dataDir, { ...current, duplicates: parsed.data });
      res.json(parsed.data);
    })
  );

  return router;
}
