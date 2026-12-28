import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { registerTermAliasRoutes } from './termAliases';

/**
 * 採録の用語対応表（SiteTermAlias: 作品形式・レーティング）の口。`/api` 直下にマウントする。
 *
 * `createCreatorRolesRouter` と同じ理由・同じ形で 1 本のルータに束ねる: 口を足すたびに
 * `server/test/apiScopeCoverage.test.ts` の `buildAllRouters()` の手写しへ 1 行ずつ足すと
 * 登録漏れを誰も検出できない。口を足すときはこのファイルの中で register* を呼ぶだけにする。
 *
 * 認可はルータ内に貼らない。書き込みは writeGuard の既定（admin 限定）、API キーのスコープは
 * `apiScopeRules.ts`（GET は master GET alternation、書き込みは総称 WRITE alternation +
 * 固定パス `/term-aliases/remember`）。
 */
export function createSiteTermsRouter(db: PrismaClient) {
  const router = Router();

  registerTermAliasRoutes(router, db);

  return router;
}
