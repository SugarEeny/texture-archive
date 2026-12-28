import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import type { RequestHandler } from 'express';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { logger } from '../../helpers/logger';
import {
  verifyPassword,
  createSession,
  getCookieOptions,
  COOKIE_NAME,
  createLoginRateLimiter
} from '../../helpers/auth';

export function createLoginRouter(db: PrismaClient, rateLimiter?: RequestHandler): Router {
  const limiter = rateLimiter ?? createLoginRateLimiter();
  const router = Router();

  router.post(
    '/login',
    limiter,
    asyncHandler(async (req, res) => {
      const { username, password } = req.body ?? {};
      if (typeof username !== 'string' || !username.trim()) {
        throw new HttpError(400, 'username は必須です');
      }
      if (typeof password !== 'string' || !password) {
        throw new HttpError(400, 'password は必須です');
      }

      const user = await db.user.findUnique({ where: { username } });

      // タイミング攻撃対策: ユーザー不在時もハッシュ検証コストを消費
      const isValid = user
        ? await verifyPassword(password, user.passwordHash)
        : await verifyPassword(password, '$argon2id$v=19$m=65536,t=3,p=4$dummy').catch(() => false);

      if (!user || !isValid) {
        throw new HttpError(401, 'ユーザー名またはパスワードが正しくありません');
      }

      // 無効化されたユーザーはログインできない。認証成功後に判定するのは、
      // 無効化の有無をパスワード試行なしに探れないようにするため
      if (user.disabledAt) {
        throw new HttpError(403, 'このアカウントは無効化されています');
      }

      const { id, expiresAt } = await createSession(db, user.id, req);
      const cookieOptions = getCookieOptions(expiresAt, req);
      logger.info('auth', 'session_cookie_issued', { secure: cookieOptions.secure });
      res.cookie(COOKIE_NAME, id, cookieOptions);
      res.json({ user: { id: user.id, username: user.username, role: user.role } });
    })
  );

  return router;
}
