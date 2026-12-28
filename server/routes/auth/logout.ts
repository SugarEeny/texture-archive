import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { createRequireAuth, deleteSession, COOKIE_NAME } from '../../helpers/auth';

export function createLogoutRouter(db: PrismaClient): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db);

  router.post(
    '/logout',
    requireAuth,
    asyncHandler(async (req, res) => {
      const session = req.session;
      if (session?.id) {
        await deleteSession(db, session.id);
      }
      res.cookie(COOKIE_NAME, '', { httpOnly: true, maxAge: 0, path: '/' });
      res.json({ ok: true });
    })
  );

  return router;
}
