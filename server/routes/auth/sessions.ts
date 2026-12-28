import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { createRequireAuth, COOKIE_NAME } from '../../helpers/auth';

/** セッション ID はそのまま返すと Cookie 相当の資格情報になる。識別用に先頭だけ見せる */
const ID_PREVIEW_LENGTH = 8;

export function createSessionsRouter(db: PrismaClient): Router {
  const router = Router();
  // /api/auth はグローバル requireAuth より前に登録されるため、ここで自前適用する
  const requireAuth = createRequireAuth(db);

  router.get(
    '/sessions',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = req.user?.id;
      if (!userId) throw new HttpError(401, '認証が必要です');
      const currentSessionId = req.cookies?.[COOKIE_NAME];

      const sessions = await db.session.findMany({
        where: { userId },
        orderBy: { lastAccessedAt: 'desc' }
      });

      res.json(
        sessions.map((s) => ({
          id: s.id.slice(0, ID_PREVIEW_LENGTH),
          // 失効操作用の識別子。完全な id は返さない
          current: s.id === currentSessionId,
          userAgent: s.userAgent,
          ip: s.ip,
          createdAt: s.createdAt.toISOString(),
          lastAccessedAt: s.lastAccessedAt.toISOString(),
          expiresAt: s.expiresAt.toISOString()
        }))
      );
    })
  );

  router.delete(
    '/sessions/:idPrefix',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = req.user?.id;
      if (!userId) throw new HttpError(401, '認証が必要です');

      const prefix = req.params.idPrefix as string;
      // 自分のセッションだけを対象にする（他人のセッションは見つからない = 404）
      const sessions = await db.session.findMany({ where: { userId } });
      const target = sessions.find((s) => s.id.slice(0, ID_PREVIEW_LENGTH) === prefix);
      if (!target) throw new HttpError(404, 'セッションが見つかりません');

      if (target.id === req.cookies?.[COOKIE_NAME]) {
        throw new HttpError(400, '現在のセッションはログアウトから終了してください');
      }

      // Cookie 破棄ではなく Session 行の削除で失効させる
      // （validateSession が毎回 DB を引くので即時反映される）
      await db.session.delete({ where: { id: target.id } });
      res.json({ success: true });
    })
  );

  return router;
}
