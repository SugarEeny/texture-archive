import type { EntityMergeDb } from './entityMerge/kinds';
import type { PrismaClient } from './prismaClient';

/**
 * プラットフォームの統合で from を消す前に、引き継ぎ先（PlatformRedirect）を記録する。
 *
 * ① from を指していた記録を to へ付け替える（A→B のあと B→C で A→C。常に 1 ホップ）
 * ② (from, from の現在の name, to) を入れる
 */
export async function movePlatformRedirects(
  db: EntityMergeDb,
  fromId: number,
  toId: number
): Promise<void> {
  if (fromId === toId) return;
  await db.platformRedirect.updateMany({
    where: { toPlatformId: fromId },
    data: { toPlatformId: toId }
  });
  const from = await db.platform.findUnique({ where: { id: fromId }, select: { name: true } });
  if (from === null) return;
  await db.platformRedirect.upsert({
    where: { fromPlatformId: fromId },
    create: { fromPlatformId: fromId, fromName: from.name, toPlatformId: toId },
    update: { fromName: from.name, toPlatformId: toId }
  });
}

/**
 * 保存済み条件の platform ID を引き継ぎ先へ読み替える（重複は除き、入力順を保つ）。
 *
 * 記録の無い ID は落とさずそのまま返す（存在しない ID で絞ると 0 件、を変えない）。
 * 空なら DB を引かない。存在フラグのキャッシュは持たない（pid が空なら引かないので
 * 統合を使わない人にクエリは増えず、afterRestore 等の無効化も要らない）。
 */
export async function expandPlatformIds(db: PrismaClient, ids: number[]): Promise<number[]> {
  if (!ids.length) return [];
  const rows = await db.platformRedirect.findMany({
    where: { fromPlatformId: { in: ids } },
    select: { fromPlatformId: true, toPlatformId: true }
  });
  const to = new Map(rows.map((r) => [r.fromPlatformId, r.toPlatformId]));
  return [...new Set(ids.map((id) => to.get(id) ?? id))];
}
