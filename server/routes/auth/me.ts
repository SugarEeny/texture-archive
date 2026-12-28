import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { createRequireAuth } from '../../helpers/auth';

export function createMeRouter(db: PrismaClient): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db);

  router.get('/me', requireAuth, (req, res) => {
    const user = req.user;
    if (!user) {
      res.status(401).json({ error: '認証が必要です' });
      return;
    }
    res.json({ user: { id: user.id, username: user.username, role: user.role } });
  });

  return router;
}
