import type { PrismaClient, Prisma } from '../prismaClient';
import { normalizeSourceTerm } from './normalizeSourceTerm';
import type { SiteTermKind } from './siteTermKind';

/** $transaction の中からも呼べるようにトランザクションクライアントも受ける（tagResolver.ts と同じ） */
type Db = PrismaClient | Prisma.TransactionClient;

/**
 * 採録の用語表記（作品形式・レーティング）を、対応表 `SiteTermAlias` でマスタ id へ引く。
 * **読むだけで何も書かない**。`resolveSourceRoles`（役割版）と同型。
 *
 * 戻り値は**入力と同じ順・同じ長さ**で、対応が無い位置は null（= 未割当。既定へ倒さない）。
 * `kind` が違えば別の鍵として扱う（同じ platformId・同じ表記でも workFormat と ageRating は
 * 別行）。呼び出し側（`GET /inbox/collected/:id/resolved`）が `payload.ageRating` /
 * `payload.workFormat` と同じ index で突き合わせるので、Map ではなく配列で返す。
 *
 * 何件渡しても 1 クエリ（`sourceTerm: { in }`）。参照側でもここで `normalizeSourceTerm` を
 * 通すので、拡張が NFD や前後空白付きで送ってきても NFC 保存行に当たる。空配列なら
 * クエリを撃たない。
 */
export async function resolveSiteTerms(
  db: Db,
  platformId: number,
  kind: SiteTermKind,
  terms: readonly string[]
): Promise<(string | null)[]> {
  if (terms.length === 0) return [];

  const keys = terms.map(normalizeSourceTerm);
  const rows = await db.siteTermAlias.findMany({
    where: { platformId, kind, sourceTerm: { in: [...new Set(keys)] } },
    select: { sourceTerm: true, targetId: true }
  });
  const byTerm = new Map(rows.map((r) => [r.sourceTerm, r.targetId]));
  return keys.map((k) => byTerm.get(k) ?? null);
}
