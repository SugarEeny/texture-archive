import { Router } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { customViewSchema } from '../../helpers/appSettings';
import { readUserViews, writeUserSetting } from '../../helpers/userSettings/store';
import { requireUserId } from '../../helpers/requestUser';

const viewsBodySchema = z.array(customViewSchema);

/**
 * 作品一覧のカスタムビュー。配列の順序がサイドバーの表示順を兼ねるため、
 * 個別の CRUD ではなく配列を丸ごと差し替える（completionLists と同じ方式）。
 *
 * v15 でユーザー個人の設定になった（UserSetting テーブル）。
 */
export function createSettingsViewsRouter(db: PrismaClient) {
  const router = Router();

  router.get(
    '/settings/views',
    asyncHandler(async (req, res) => {
      res.json(await readUserViews(db, requireUserId(req)));
    })
  );

  router.put(
    '/settings/views',
    asyncHandler(async (req, res) => {
      const parsed = viewsBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, 'Invalid custom views', { issues: parsed.error.issues });
      }
      await writeUserSetting(db, requireUserId(req), 'views', parsed.data);
      res.json(parsed.data);
    })
  );

  return router;
}
