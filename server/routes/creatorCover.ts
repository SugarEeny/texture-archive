import { Router } from 'express';
import { rawImageBody } from '../helpers/rawImageBody';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { CREATOR_COVER_KIND, writeEntityBanner } from '../helpers/entityBanner';
import { createCreatorCoverCleanup } from '../helpers/entityIcon/cleanupEntityIcons';

/**
 * クリエイターのカバー画像を人が登録・差し替え・削除する口。
 * 配信は `GET /media/creators/:id/cover`（media.ts）。
 */
export function createCreatorCoverRouter(db: PrismaClient, dataDir: string) {
  const router = Router();
  const cleanupCover = createCreatorCoverCleanup(db, dataDir);

  const requireCreator = async (raw: string | string[]) => {
    const id = Number(raw);
    const creator =
      Number.isInteger(id) && id > 0 ? await db.creator.findUnique({ where: { id } }) : null;
    if (!creator) {
      throw new HttpError(404, 'クリエイターが見つかりません');
    }
    return creator;
  };

  router.post(
    '/creators/:id/cover',
    rawImageBody(),
    asyncHandler(async (req, res) => {
      const { id, coverPath: previous } = await requireCreator(req.params.id);
      // 順序が要: 新ファイルを書く → DB を更新する → 古いファイルを消す。
      // 先に古い方を消すと、DB 更新に失敗したとき DB が消えたファイルを指してしまう
      const coverPath = await writeEntityBanner(
        dataDir,
        CREATOR_COVER_KIND,
        id,
        req.body as Buffer
      );
      await db.creator.update({ where: { id }, data: { coverPath } });
      // 前の画像は統合で引き継いだ別ディレクトリのものかもしれないので、手放した値として渡す
      await cleanupCover(id, [previous]);
      res.json({ id, coverPath });
    })
  );

  router.delete(
    '/creators/:id/cover',
    asyncHandler(async (req, res) => {
      const { id, coverPath: previous } = await requireCreator(req.params.id);
      // 未設定でも同じ結果になる（冪等）
      await db.creator.update({ where: { id }, data: { coverPath: null } });
      await cleanupCover(id, [previous]);
      res.json({ id, coverPath: null });
    })
  );

  return router;
}
