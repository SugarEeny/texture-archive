import { Router } from 'express';
import type { RequestHandler } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { createLoginRouter } from './login';
import { createMeRouter } from './me';
import { createLogoutRouter } from './logout';
import { createPasswordRouter } from './password';
import { createSessionsRouter } from './sessions';
import { createApiKeysRouter } from './apiKeys';

export function createAuthRouter(db: PrismaClient, rateLimiter?: RequestHandler): Router {
  const router = Router();
  router.use(createLoginRouter(db, rateLimiter));
  router.use(createMeRouter(db));
  router.use(createLogoutRouter(db));
  router.use(createPasswordRouter(db));
  router.use(createSessionsRouter(db));
  // API キーの管理をここに置くのが要点。/api/auth は createApiKeyAuth より前に
  // マウントされるため、キー自身でキーを発行する経路が構造的に生まれない
  router.use(createApiKeysRouter(db));
  return router;
}
