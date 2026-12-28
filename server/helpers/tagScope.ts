import type { Prisma } from './prismaClient';
import { ADULT_MATURITY_RATING_ID } from '../config/masterData';
import { isUnrestricted, type AccessScope } from './contentScope';

/**
 * 成人向けタグ（Tag.adult）の可視判定。
 *
 * R18 の作品を見てよい人（admin・制限の無い人・r18 を許可された人）にだけ成人向けタグを見せる。
 * 見えない人には、タグを返す全部の経路で「存在しないタグ」と同じ扱いにする:
 *   ① 集合を返す経路は where 断片（tagVisibleWhere / assignmentVisibleWhere）で落とす
 *   ② タグ 1 件を開く経路は 404（403 だと存在が漏れる）
 * 経路の網羅は server/test/adultTagRestriction.test.ts で縦断的に固定する。
 *
 * allowUnrated（未設定作品の可否）は作品だけの規則で、タグには効かせない。
 *
 * 書き込み経路は対象にしていない。writeGuard が GET 以外を admin 限定にしていて、admin は常に
 * 見えるため。**この前提が崩れたら**（role=user が作品編集を保存できるようになったら）、
 * 見えないタグが保存で付け外しされないようにする必要がある。
 */

/** 成人向けタグを見てよいか */
export function canSeeAdultTags(scope: AccessScope): boolean {
  if (isUnrestricted(scope)) return true;
  return (scope.allowedMaturityIds as string[]).includes(ADULT_MATURITY_RATING_ID);
}

/** Tag に対する条件。見える人には undefined（条件を付けない） */
export function tagVisibleWhere(scope: AccessScope): Prisma.TagWhereInput | undefined {
  return canSeeAdultTags(scope) ? undefined : { adult: false };
}

/** タグの付与（ContentTagAssignment / ContentAnnotationTag）の include where 用 */
export function assignmentVisibleWhere(scope: AccessScope): { tag: { adult: false } } | undefined {
  return canSeeAdultTags(scope) ? undefined : { tag: { adult: false } };
}

/** 単品・後処理用。adult は Tag.adult をそのまま渡す */
export function isTagVisible(scope: AccessScope, adult: boolean): boolean {
  return !adult || canSeeAdultTags(scope);
}
