import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { registerCreatorTypeRoutes } from './creatorTypes';
import { registerRoleAliasRoutes } from './roleAliases';

/**
 * 役割マスタ（CreatorType）と採録の役割対応表（CreatorRoleAlias）の口。`/api` 直下にマウントする。
 *
 * **1 本のルータに束ねている**のは inbox/index.ts と同じ理由: `server/test/apiScopeCoverage.test.ts` の
 * `buildAllRouters()` がルータ一覧を手写ししており、口を足すたびにあの手写しへ 1 行ずつ足すと
 * 登録漏れを誰も検出できない。口を足すときはこのファイルの中で register* を呼ぶだけにする。
 *
 * 認可はルータ内に貼らない。書き込みは writeGuard の既定（admin 限定）、API キーのスコープは
 * `apiScopeRules.ts`（creator-types は文字列 id の専用ルール / role-aliases は総称 alternation）。
 */
export function createCreatorRolesRouter(db: PrismaClient) {
  const router = Router();

  // roleAliases は固定パス `/role-aliases/remember` を `/role-aliases/:id` より先に登録している
  // （tags.ts の約束）。creatorTypes とパスが交わらないので束ねる順序自体に意味は無い
  registerRoleAliasRoutes(router, db);
  registerCreatorTypeRoutes(router, db);

  return router;
}
