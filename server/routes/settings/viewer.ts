import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { viewerSettingsSchema } from '../../helpers/appSettings';
import { readUserViewerSettings, writeUserSetting } from '../../helpers/userSettings/store';
import { requireUserId } from '../../helpers/requestUser';

/** ビューア設定は v15 でユーザー個人の設定になった（UserSetting テーブル） */
export function createSettingsViewerRouter(db: PrismaClient) {
  const router = Router();

  router.get(
    '/settings/viewer',
    asyncHandler(async (req, res) => {
      res.json(await readUserViewerSettings(db, requireUserId(req)));
    })
  );

  router.put(
    '/settings/viewer',
    asyncHandler(async (req, res) => {
      const parsed = viewerSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, 'Invalid viewer settings', {
          issues: parsed.error.issues
        });
      }
      // 行単位の upsert なので、appSettings のような read → merge → write の
      // lost update は起きない
      await writeUserSetting(db, requireUserId(req), 'viewer', parsed.data);
      res.json(parsed.data);
    })
  );

  return router;
}
