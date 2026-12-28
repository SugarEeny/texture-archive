/**
 * クリエイター・出版社（サークル）・シリーズの統合の下見。**書き込みは一切しない**。
 *
 * 検証（400 自分自身 → 404 未存在 → 409 衝突）・名前と別名の決定・件数の算出をここへ集約し、
 * `/merge/preview` と `/merge`（実行、後続コミット）の両方がこの関数を通ることで
 * 「下見 = 実行」を保証する。`applyMerge.ts` は `$transaction` の中からこの関数を
 * 呼び直し、実行直前の状態で同じ検証・同じ counts を取り直す
 * （前例: `server/helpers/duplicates/applyMerge.ts` が `previewMerge` を内部で呼ぶ形）。
 */
import { HttpError } from '../HttpError';
import { getEntityMergeKindOps, type EntityMergeDb } from './kinds';
import { assertNotSelfMerge, resolveMergeNaming } from './mergePlan';
import type { EntityMergeInput, EntityMergeKind, EntityMergePreview } from './types';

export async function previewMerge(
  db: EntityMergeDb,
  kind: EntityMergeKind,
  input: EntityMergeInput
): Promise<EntityMergePreview> {
  assertNotSelfMerge(input);

  const ops = getEntityMergeKindOps(kind);
  const [from, to] = await Promise.all([ops.load(db, input.fromId), ops.load(db, input.toId)]);
  if (from === null || to === null) {
    throw new HttpError(404, '統合対象が見つかりません');
  }

  const naming = resolveMergeNaming({ from, to, keepName: input.keepName });
  await ops.findConflicts(db, {
    from,
    to,
    finalName: naming.finalName,
    keepName: input.keepName
  });

  const counts = await ops.count(db, from.id, to.id);

  return { from, to, finalName: naming.finalName, newAliases: naming.newAliases, counts };
}
