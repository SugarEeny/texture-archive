import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { createRequireAuth, hashPassword, verifyPassword, COOKIE_NAME } from '../../helpers/auth';

const MIN_PASSWORD_LENGTH = 8;

export function createPasswordRouter(db: PrismaClient): Router {
  const router = Router();
  // /api/auth はグローバル requireAuth（server/index.ts）より前に登録されるため、
  // ここで自前適用しないと無認証で叩ける穴になる（logout.ts / me.ts と同じ理由）
  const requireAuth = createRequireAuth(db);

  router.put(
    '/password',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = req.user?.id;
      if (!userId) throw new HttpError(401, '認証が必要です');

      const { currentPassword, newPassword } = req.body ?? {};
      if (typeof currentPassword !== 'string' || !currentPassword) {
        throw new HttpError(400, '現在のパスワードは必須です');
      }
      if (typeof newPassword !== 'string' || newPassword.length < MIN_PASSWORD_LENGTH) {
        throw new HttpError(400, `パスワードは${MIN_PASSWORD_LENGTH}文字以上で入力してください`);
      }

      const user = await db.user.findUnique({ where: { id: userId } });
      if (!user) throw new HttpError(401, '認証が必要です');

      if (!(await verifyPassword(currentPassword, user.passwordHash))) {
        throw new HttpError(400, '現在のパスワードが正しくありません');
      }

      await db.user.update({
        where: { id: userId },
        data: { passwordHash: await hashPassword(newPassword) }
      });

      // 他端末のセッションだけ失効させる。自分の Cookie を維持するのは、
      // パスワード変更のたびに再ログインを強いると操作が途切れるため
      const currentSessionId = req.cookies?.[COOKIE_NAME];
      await db.session.deleteMany({
        where: { userId, ...(currentSessionId ? { NOT: { id: currentSessionId } } : {}) }
      });

      res.status(204).end();
    })
  );

  return router;
}
