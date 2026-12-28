import type { Prisma } from './prismaClient';

/**
 * 視聴制限（MaturityRating）の判定。
 *
 * 強制点は2層に集約する:
 *   ① 単品ガード（server/middleware/accessScope.ts）— /contents/:id 系と
 *      /media/:id/thumbnail。詳細・ページ画像・動画セグメント等をまとめて塞ぐ
 *   ② where フラグメント（本ファイルの maturityWhere）— 集合を返す経路。
 *      一覧・類似・補完リスト・overview 等、単品ガードでは塞げないもの
 *
 * 書き込み系は role='user' が一律 403（writeGuard）なので、制限の対象は GET のみ。
 */
export interface AccessScope {
  userId: string;
  isAdmin: boolean;
  /** 閲覧を許可された MaturityRating の id 集合。**null は「制限なし」** */
  allowedMaturityIds: string[] | null;
  /** maturityRatingId が未設定（null）の作品を見せるか。制限ユーザーにのみ効く */
  allowUnrated: boolean;
}

/** 制限が一切掛かっていない（admin、または許可行が0件）か */
export function isUnrestricted(scope: AccessScope): boolean {
  return scope.isAdmin || scope.allowedMaturityIds === null;
}

/**
 * Content に対する制限条件。制限なしなら undefined を返す。
 *
 * **必ず `where.AND` へ push すること。** `Object.assign(where, ...)` でマージすると
 * 既存の `where.maturityRatingId`（ユーザー指定の mr パラメータ）や `where.OR`
 * （buildScopeFilter の creatorId 分岐）と衝突し、片方が黙って消える。
 */
export function maturityWhere(scope: AccessScope): Prisma.ContentWhereInput | undefined {
  if (isUnrestricted(scope)) return undefined;
  const ids = scope.allowedMaturityIds as string[];
  if (scope.allowUnrated) {
    return { OR: [{ maturityRatingId: { in: ids } }, { maturityRatingId: null }] };
  }
  return { maturityRatingId: { in: ids } };
}

/** where 配列へ制限条件を足す。undefined の場合は何もしない */
export function withMaturity(
  where: Prisma.ContentWhereInput,
  scope: AccessScope
): Prisma.ContentWhereInput {
  const clause = maturityWhere(scope);
  if (!clause) return where;
  const existing = Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : [];
  return { ...where, AND: [...existing, clause] };
}

/** 単品判定。maturityRatingId は Content.maturityRatingId をそのまま渡す */
export function isContentVisible(scope: AccessScope, maturityRatingId: string | null): boolean {
  if (isUnrestricted(scope)) return true;
  if (maturityRatingId === null) return scope.allowUnrated;
  return (scope.allowedMaturityIds as string[]).includes(maturityRatingId);
}
