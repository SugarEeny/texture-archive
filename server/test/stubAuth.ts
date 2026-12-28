import type { RequestHandler } from 'express';
import type { PrismaClient } from '../helpers/prismaClient';

/**
 * ルートテスト用の認証コンテキスト注入。
 *
 * ルートテストの多くは `createTestApp` を使わず express を手組みしており、
 * `requireAuth` を通らないため `req.user` が undefined のままになる。
 * 進捗・ブックマークが userId スコープになると、これらのルートは req.user を
 * 前提にするので、テスト側でも同じ形の認証コンテキストを載せる必要がある。
 *
 * 本番の requireAuth と違い DB のセッションは引かない（テストの関心事ではない）。
 */

/** 各テストが共有する固定ユーザー ID。FK 制約があるため ensureTestUser で行も作る */
export const TEST_USER_ID = 'test-user-fixture';
export const TEST_ADMIN_ID = 'test-admin-fixture';

interface StubUser {
  id?: string;
  username?: string;
  role?: string;
  /** 視聴制限。省略時は制限なし（null）。指定すると制限ユーザーとして振る舞う */
  allowedMaturityIds?: string[] | null;
  allowUnrated?: boolean;
}

/**
 * requireAuth + createAccessScope 相当。express.json() の後、ルータより前に挟む。
 * req.scope も載せるのは、集合系ルートが requireScope(req) を呼ぶため。
 */
export function stubAuth(user: StubUser = {}): RequestHandler {
  const id = user.id ?? TEST_USER_ID;
  const role = user.role ?? 'admin';
  const resolved = { id, username: user.username ?? 'testfixture', role };
  const scope = {
    userId: id,
    isAdmin: role === 'admin',
    allowedMaturityIds: user.allowedMaturityIds ?? null,
    allowUnrated: user.allowUnrated ?? true
  };
  return (req, _res, next) => {
    req.user = resolved;
    req.scope = scope;
    next();
  };
}

/**
 * ContentProgress.userId 等の外部キーが参照する users 行を用意する。
 * upsert なので beforeEach で毎回呼んでよい。
 *
 * 注意: `user.deleteMany()` を呼ぶテストと DB を共有すると、この行が消えて
 * FK エラー（P2003）になる。共有 test.db を使うテストでは特に注意する
 * （auth 系テストは専用 numbered DB へ退避済み）。
 */
export async function ensureTestUser(
  db: PrismaClient,
  id: string = TEST_USER_ID,
  role: string = 'admin'
): Promise<string> {
  await db.user.upsert({
    where: { id },
    create: { id, username: `fixture-${id}`, passwordHash: 'test-only', role },
    update: {}
  });
  return id;
}
