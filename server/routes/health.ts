import { Router } from 'express';

/**
 * 死活確認の口（Docker の HEALTHCHECK 用）。Cookie を持たない wget から叩くので
 * 認証ガードより前にマウントする。プロセスが要求に応えられることだけを示し、情報は何も返さない。
 */
export function createHealthRouter(): Router {
  const router = Router();
  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  return router;
}
