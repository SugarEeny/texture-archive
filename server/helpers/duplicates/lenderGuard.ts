import { HttpError } from '../HttpError';
import type { PrismaClient } from '../prismaClient';

/**
 * ファイル実体を貸している作品の削除を止める。
 *
 * `Content.fileSourceContentId` の `onDelete: Restrict` は**物理削除しか止めない**。
 * 論理削除（deletedAt の update）は素通りするので、アプリ側のこのガードが本体になる。
 * FK は「経路を 1 つ漏らしても DB が止める」最後の砦という位置づけ。
 *
 * ゴミ箱にある借り手も対象に含める。実体への参照は生きていて、復元されうるため。
 * FK も deletedAt を見ないので、扱いを揃えておく。
 */
export async function assertNoBorrowers(db: PrismaClient, ids: readonly number[]): Promise<void> {
  if (ids.length === 0) return;

  // 削除は子バリアントも巻き込むので、子が貸し元になっている場合も止める必要がある
  const targets = await db.content.findMany({
    where: { OR: [{ id: { in: [...ids] } }, { parentContentId: { in: [...ids] } }] },
    select: { id: true }
  });
  if (targets.length === 0) return;

  const borrowers = await db.content.findMany({
    where: { fileSourceContentId: { in: targets.map((t) => t.id) } },
    select: { id: true, title: true, fileSourceContentId: true }
  });
  if (borrowers.length === 0) return;

  const lenderIds = [...new Set(borrowers.map((b) => b.fileSourceContentId as number))];
  const lenders = await db.content.findMany({
    where: { id: { in: lenderIds } },
    select: { id: true, title: true }
  });
  const titleById = new Map(lenders.map((l) => [l.id, l.title]));

  // 一括削除でも部分適用しない。1 件でも貸し元が混ざったら全体を拒否する。
  // 可視性による黙った絞り込み（resolveVisibleIds）と違い、これはユーザーに
  // 見せるべき条件で、undo の無い操作を一部だけ実行するのが最悪だから
  const blocked = lenderIds.map((id) => ({
    id,
    title: titleById.get(id) ?? '',
    borrowers: borrowers
      .filter((b) => b.fileSourceContentId === id)
      .map((b) => ({ id: b.id, title: b.title }))
  }));

  throw new HttpError(409, '他の作品がこの作品のファイル実体を参照しています', { blocked });
}
