import { Router } from 'express';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import {
  readAppSettings,
  writeAppSettings,
  uploadsSettingsSchema
} from '../../helpers/appSettings';
import { createRequireAdmin } from '../../helpers/auth';

/**
 * アップロードの安全弁の設定（`data/settings.json` の uploads）。
 *
 * 1ファイルの上限・ディスク予約はサーバー全体の取り込み動作なので、
 * settings/duplicates.ts と同形で **GET は表示用に全員可 / PUT は admin 限定**。
 * 再起動なしで次のアップロードから効かせるため、中継側は毎回このファイルを読み直す。
 */
export function createSettingsUploadsRouter(dataDir: string) {
  const router = Router();

  router.get(
    '/settings/uploads',
    asyncHandler(async (_req, res) => {
      const settings = await readAppSettings(dataDir);
      res.json(settings.uploads);
    })
  );

  router.put(
    '/settings/uploads',
    // サーバー全体の設定なので変更は admin 限定（GET は表示用に全員可）
    createRequireAdmin(),
    asyncHandler(async (req, res) => {
      // .strict(): 効かないキーを黙って受けて「設定したのに変わらない」を作らない
      const parsed = uploadsSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, 'Invalid uploads settings', { issues: parsed.error.issues });
      }
      // read → merge → write は依存関係があるため直列
      const current = await readAppSettings(dataDir);
      await writeAppSettings(dataDir, { ...current, uploads: parsed.data });
      res.json(parsed.data);
    })
  );

  return router;
}
