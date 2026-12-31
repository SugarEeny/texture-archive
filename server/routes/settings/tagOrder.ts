import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { tagOrderSettingSchema } from '../../helpers/userSettings/schema';
import { readUserTagOrderSetting, writeUserSetting } from '../../helpers/userSettings/store';
import { requireUserId } from '../../helpers/requestUser';

/**
 * タグの候補の並び順の個人設定（UserSetting テーブル）。自分の行だけを書くので、
 * `writeGuard.ts` の USER_WRITABLE で role=user にも PUT を許している。
 */
export function createSettingsTagOrderRouter(db: PrismaClient) {
  const router = Router();

  router.get(
    '/settings/tag-order',
    asyncHandler(async (req, res) => {
      res.json(await readUserTagOrderSetting(db, requireUserId(req)));
    })
  );

  router.put(
    '/settings/tag-order',
    asyncHandler(async (req, res) => {
      const parsed = tagOrderSettingSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, 'Invalid tag order setting', { issues: parsed.error.issues });
      }
      await writeUserSetting(db, requireUserId(req), 'tagOrder', parsed.data);
      res.json(parsed.data);
    })
  );

  return router;
}
