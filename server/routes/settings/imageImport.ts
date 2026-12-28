import { Router } from 'express';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import {
  readAppSettings,
  writeAppSettings,
  imageImportSettingsSchema
} from '../../helpers/appSettings';
import { createRequireAdmin } from '../../helpers/auth';

/**
 * 取り込む画像（アイコン・バナー）の加工設定（`data/settings.json` の imageImport）。
 *
 * サーバー全体の取り込み動作なので、settings/uploads.ts と同形で **GET は表示用に全員可 / PUT は admin 限定**。
 * 保存関数が毎回このファイルを読み直すため、再起動なしで次の保存から効く。
 */
export function createSettingsImageImportRouter(dataDir: string) {
  const router = Router();

  router.get(
    '/settings/image-import',
    asyncHandler(async (_req, res) => {
      const settings = await readAppSettings(dataDir);
      res.json(settings.imageImport);
    })
  );

  router.put(
    '/settings/image-import',
    createRequireAdmin(),
    asyncHandler(async (req, res) => {
      // .strict(): 効かないキーを黙って受けて「設定したのに変わらない」を作らない
      const parsed = imageImportSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, 'Invalid image import settings', { issues: parsed.error.issues });
      }
      // read → merge → write は依存関係があるため直列。他のキーは残す
      const current = await readAppSettings(dataDir);
      await writeAppSettings(dataDir, { ...current, imageImport: parsed.data });
      res.json(parsed.data);
    })
  );

  return router;
}
