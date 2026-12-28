import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { sharedVisibilitySettingSchema } from '../../helpers/userSettings/schema';
import {
  readUserSharedVisibilitySetting,
  writeUserSetting
} from '../../helpers/userSettings/store';
import { requireUserId } from '../../helpers/requestUser';

/**
 * 他のユーザーの共有を一覧に出すかの個人設定（UserSetting テーブル）。PUT は丸ごと差し替えで、自分の行だけを書く。
 * role=user も自分の分は書けるように `writeGuard.ts` の USER_WRITABLE に
 * `PUT /settings/shared-visibility` を追加してある。
 */
export function createSettingsSharedVisibilityRouter(db: PrismaClient) {
  const router = Router();

  router.get(
    '/settings/shared-visibility',
    asyncHandler(async (req, res) => {
      res.json(await readUserSharedVisibilitySetting(db, requireUserId(req)));
    })
  );

  router.put(
    '/settings/shared-visibility',
    asyncHandler(async (req, res) => {
      const parsed = sharedVisibilitySettingSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, 'Invalid shared visibility setting', {
          issues: parsed.error.issues
        });
      }
      await writeUserSetting(db, requireUserId(req), 'sharedVisibility', parsed.data);
      res.json(parsed.data);
    })
  );

  return router;
}
