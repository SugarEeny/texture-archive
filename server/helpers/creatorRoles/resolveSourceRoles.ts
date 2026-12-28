import type { PrismaClient, Prisma } from '../prismaClient';
import { normalizeSourceRole } from './normalizeSourceRole';

/** $transaction の中からも呼べるようにトランザクションクライアントも受ける（tagResolver.ts と同じ） */
type Db = PrismaClient | Prisma.TransactionClient;

/**
 * 採録の役割表記を、対応表 `CreatorRoleAlias` で役割 id（`CreatorType.id`）へ引く。**読むだけで何も書かない**。
 *
 * 戻り値は**入力と同じ順・同じ長さ**で、対応が無い位置は null（= 未割当。既定の役割へ倒さない —
 * 未知の表記は人に出す）。呼び出し側（`GET /inbox/collected/:id/resolved`）が `payload.creators` と
 * 同じ index で突き合わせるので、Map ではなく配列で返す。
 *
 * 何件渡しても 1 クエリ（`sourceRole: { in }`）。参照側でもここで `normalizeSourceRole` を通すので、
 * 拡張が NFD や前後空白付きで送ってきても NFC 保存行に当たる。空配列ならクエリを撃たない。
 */
export async function resolveSourceRoles(
  db: Db,
  platformId: number,
  sourceRoles: readonly string[]
): Promise<(string | null)[]> {
  if (sourceRoles.length === 0) return [];

  const keys = sourceRoles.map(normalizeSourceRole);
  const rows = await db.creatorRoleAlias.findMany({
    where: { platformId, sourceRole: { in: [...new Set(keys)] } },
    select: { sourceRole: true, creatorTypeId: true }
  });
  const byRole = new Map(rows.map((r) => [r.sourceRole, r.creatorTypeId]));
  return keys.map((k) => byRole.get(k) ?? null);
}
