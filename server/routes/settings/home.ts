import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { homeSettingSchema } from '../../helpers/userSettings/schema';
import { readUserHomeSetting, writeUserSetting } from '../../helpers/userSettings/store';
import { requireUserId } from '../../helpers/requestUser';

/**
 * `/`（アプリの入口）を開いたときの行き先。ユーザー個人の設定（UserSetting テーブル）なので、
 * 端末を変えても同じ場所に着地する。role=user も自分の分は書けるように
 * `writeGuard.ts` の USER_WRITABLE に `PUT /settings/home` を追加してある。
 *
 * **ダッシュボードの存在は検証しない**。盤は設定後に削除され得るため、書き込み時に確かめても
 * 「行き止まりが起きない」保証にはならない。行き先の解決はフロント（`resolveHomePath`）が
 * 手元の一覧と突き合わせて行い、消えていれば先頭の盤 → 空状態の順に倒す。
 */
export function createSettingsHomeRouter(db: PrismaClient) {
  const router = Router();

  router.get(
    '/settings/home',
    asyncHandler(async (req, res) => {
      res.json(await readUserHomeSetting(db, requireUserId(req)));
    })
  );

  router.put(
    '/settings/home',
    asyncHandler(async (req, res) => {
      const parsed = homeSettingSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, 'Invalid home setting', { issues: parsed.error.issues });
      }
      await writeUserSetting(db, requireUserId(req), 'home', parsed.data);
      res.json(parsed.data);
    })
  );

  return router;
}
