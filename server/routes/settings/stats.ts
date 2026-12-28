import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { readAppSettings, writeAppSettings, statsSettingsSchema } from '../../helpers/appSettings';
import { userStatsSettingsSchema } from '../../helpers/userSettings/schema';
import { readUserStatsSettings, writeUserSetting } from '../../helpers/userSettings/store';
import { createRequireAdmin } from '../../helpers/auth';
import { requireUserId } from '../../helpers/requestUser';

/**
 * 統計の設定。**保存先が2系統ある**ため、同じファイルにまとめてパスで分ける。
 *
 * - `/settings/stats`（`data/settings.json`）— 集計の意味を決める全体設定。
 *   日の境界・TZ オフセット・読了閾値・アイドル上限。個人ごとに変えられると
 *   同じ ViewSession が人によって別の日・別の読了判定になり scope=all が合算できない。
 *   GET は表示用に全員可 / **PUT は admin 限定**（settings/video.ts と同形）。
 * - `/settings/user-stats`（UserSetting テーブル）— 自分の記録を残すかどうかだけ。
 *   role=user も書けるので `writeGuard.ts` の USER_WRITABLE に追加してある。
 *
 * **同一パスに GET/PUT の権限差を持たせない**。1つのパスに寄せると、個人設定を
 * 通すために writeGuard へ足した瞬間に全体設定の admin 限定が崩れる。
 */
export function createSettingsStatsRouter(dataDir: string, db: PrismaClient) {
  const router = Router();

  router.get(
    '/settings/stats',
    asyncHandler(async (_req, res) => {
      const settings = await readAppSettings(dataDir);
      res.json(settings.stats);
    })
  );

  router.put(
    '/settings/stats',
    // 集計の意味を全ユーザー分まとめて変えるので admin 限定（GET は表示用に全員可）
    createRequireAdmin(),
    asyncHandler(async (req, res) => {
      const parsed = statsSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, 'Invalid stats settings', { issues: parsed.error.issues });
      }
      // read → merge → write は依存関係があるため直列
      const current = await readAppSettings(dataDir);
      await writeAppSettings(dataDir, { ...current, stats: parsed.data });
      res.json(parsed.data);
    })
  );

  router.get(
    '/settings/user-stats',
    asyncHandler(async (req, res) => {
      res.json(await readUserStatsSettings(db, requireUserId(req)));
    })
  );

  router.put(
    '/settings/user-stats',
    asyncHandler(async (req, res) => {
      const parsed = userStatsSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, 'Invalid user stats settings', { issues: parsed.error.issues });
      }
      // 行単位の upsert なので、appSettings のような read → merge → write の
      // lost update は起きない
      await writeUserSetting(db, requireUserId(req), 'stats', parsed.data);
      res.json(parsed.data);
    })
  );

  return router;
}
