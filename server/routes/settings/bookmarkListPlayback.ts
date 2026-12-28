import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { bookmarkListPlaybackSettingSchema } from '../../helpers/userSettings/schema';
import {
  readUserBookmarkListPlaybackSetting,
  writeUserSetting
} from '../../helpers/userSettings/store';
import { requireUserId } from '../../helpers/requestUser';

/**
 * ブックマークリストの連続再生の個人設定（UserSetting テーブル）。PUT は丸ごと差し替えで、自分の行だけを書く。
 * role=user も自分の分は書けるように `writeGuard.ts` の USER_WRITABLE に
 * `PUT /settings/bookmark-list-playback` を追加してある。
 */
export function createSettingsBookmarkListPlaybackRouter(db: PrismaClient) {
  const router = Router();

  router.get(
    '/settings/bookmark-list-playback',
    asyncHandler(async (req, res) => {
      res.json(await readUserBookmarkListPlaybackSetting(db, requireUserId(req)));
    })
  );

  router.put(
    '/settings/bookmark-list-playback',
    asyncHandler(async (req, res) => {
      const parsed = bookmarkListPlaybackSettingSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, 'Invalid bookmark list playback setting', {
          issues: parsed.error.issues
        });
      }
      await writeUserSetting(db, requireUserId(req), 'bookmarkListPlayback', parsed.data);
      res.json(parsed.data);
    })
  );

  return router;
}
