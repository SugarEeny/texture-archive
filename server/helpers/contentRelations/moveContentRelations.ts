import type { Prisma } from '../prismaClient';
import { externalPairKey, toOwnedColumns, viewRelationFrom } from './relationPair';
import { toRelationRole } from './roles';

type Tx = Prisma.TransactionClient;

/** 付け替えで書き換える列。pairKey は衝突の判定に使うので必ず持つ */
interface MovedColumns {
  contentId: number;
  pairKey: string;
  partnerContentId?: number;
  role?: string;
}

/**
 * 本体 fromId の関連付けを本体 toId へ移す（重複統合・本体の入れ替え）。トランザクションの中で呼ぶ。
 *
 * 向きと pairKey は toId を基準に組み直す。toId との関連（自分自身になる）と、
 * toId に同じ組がすでにある行は捨てる（移し先の側を優先）。
 */
export async function moveContentRelations(tx: Tx, fromId: number, toId: number): Promise<void> {
  if (fromId === toId) return;
  const rows = await tx.contentRelation.findMany({
    where: { OR: [{ contentId: fromId }, { partnerContentId: fromId }] }
  });
  if (rows.length === 0) return;

  const discarded: number[] = [];
  const moved: { id: number; data: MovedColumns }[] = [];
  for (const row of rows) {
    const { partnerId, role } = viewRelationFrom(
      { ...row, role: toRelationRole(row.role) },
      fromId
    );
    if (partnerId === toId || partnerId === fromId) {
      discarded.push(row.id);
    } else if (partnerId === null) {
      const urlKey = row.pairKey.slice(externalPairKey(fromId, '').length);
      moved.push({
        id: row.id,
        data: { contentId: toId, pairKey: externalPairKey(toId, urlKey) }
      });
    } else {
      moved.push({ id: row.id, data: toOwnedColumns(toId, partnerId, role) });
    }
  }

  // 移し先にすでにある組を先に調べる。移す行の新しい鍵どうしは重ならず（相手が別々）、
  // 移す前の鍵（fromId を含む）とも重ならないので、この順なら UNIQUE に途中で当たらない
  const taken = new Set(
    (
      await tx.contentRelation.findMany({
        where: { pairKey: { in: moved.map((m) => m.data.pairKey) } },
        select: { pairKey: true }
      })
    ).map((r) => r.pairKey)
  );
  discarded.push(...moved.filter((m) => taken.has(m.data.pairKey)).map((m) => m.id));
  if (discarded.length > 0) {
    await tx.contentRelation.deleteMany({ where: { id: { in: discarded } } });
  }
  for (const m of moved) {
    if (!taken.has(m.data.pairKey)) {
      await tx.contentRelation.update({ where: { id: m.id }, data: m.data });
    }
  }
}
