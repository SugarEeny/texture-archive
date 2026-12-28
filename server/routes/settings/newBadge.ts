import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { newBadgeSettingSchema } from '../../helpers/userSettings/schema';
import { readUserNewBadgeSetting, writeUserSetting } from '../../helpers/userSettings/store';
import { requireUserId } from '../../helpers/requestUser';

/**
 * 新着バッジの個人設定（UserSetting テーブル）。PUT は丸ごと差し替えで、自分の行だけを書く。
 * role=user も自分の分は書けるように `writeGuard.ts` の USER_WRITABLE に
 * `PUT /settings/new-badge` を追加してある。
 */
export function createSettingsNewBadgeRouter(db: PrismaClient) {
  const router = Router();

  router.get(
    '/settings/new-badge',
    asyncHandler(async (req, res) => {
      res.json(await readUserNewBadgeSetting(db, requireUserId(req)));
    })
  );

  router.put(
    '/settings/new-badge',
    asyncHandler(async (req, res) => {
      const parsed = newBadgeSettingSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, 'Invalid new badge setting', { issues: parsed.error.issues });
      }
      await writeUserSetting(db, requireUserId(req), 'newBadge', parsed.data);
      res.json(parsed.data);
    })
  );

  return router;
}
