import type { PrismaClient } from './prismaClient';

/**
 * TagRedirect の存在フラグ（モジュールレベルキャッシュ）。
 *
 * 一覧 API はホットパスで、タグ絞り込みのたびに redirect を引くと統合機能を
 * 一度も使っていないユーザーにもクエリを1本増やしてしまう。「redirect が1行でも
 * あるか」だけを覚えておき、無ければ以降クエリを撃たない。
 *
 * 3点セット（`.claude/rules/server-performance.md`）:
 * ①無効化 = 統合・分割の実行後に `invalidateTagRedirectCache()`（書き込み経路はそこだけ）
 * ②上限 = boolean 1個なのでサイズ非依存
 * ③テスト専用 `resetTagRedirectCacheForTest()`
 */
let hasRedirects: boolean | null = null;

/** タグの統合・分割を実行した後に呼ぶ（次回アクセスで存在確認をやり直す） */
export function invalidateTagRedirectCache(): void {
  hasRedirects = null;
}

/** テスト専用: 存在フラグのキャッシュをクリアする */
export function resetTagRedirectCacheForTest(): void {
  hasRedirects = null;
}

async function loadHasRedirects(db: PrismaClient): Promise<boolean> {
  if (hasRedirects === null) {
    hasRedirects = (await db.tagRedirect.findFirst({ select: { fromTagId: true } })) !== null;
  }
  return hasRedirects;
}

/**
 * タグ ID 群を「AND で結ぶべき ID 群」の配列へ展開する。
 *
 * 生きているタグは `[id]` のまま。消えたタグは TagRedirect を**1ホップだけ**引く
 * （連鎖は登録時に畳んであるので辿らない）。
 * 例: `tag=12,78` で 12→[34,56] なら `[[34,56],[78]]`。
 *
 * 引き継ぎ先が無い ID は落とさず `[id]` のまま返す。「存在しないタグで絞る = 0件」
 * という現在の挙動を変えないため。
 */
export async function expandTagIds(db: PrismaClient, ids: number[]): Promise<number[][]> {
  if (!ids.length) return [];
  if (!(await loadHasRedirects(db))) return ids.map((id) => [id]);

  const rows = await db.tagRedirect.findMany({
    where: { fromTagId: { in: ids } },
    select: { fromTagId: true, toTagId: true }
  });
  if (!rows.length) return ids.map((id) => [id]);

  // ループ内 find（O(n×m)）を避けて Map を1回だけ構築する
  const byFrom = new Map<number, number[]>();
  for (const row of rows) {
    const to = byFrom.get(row.fromTagId);
    if (to) to.push(row.toTagId);
    else byFrom.set(row.fromTagId, [row.toTagId]);
  }
  return ids.map((id) => byFrom.get(id) ?? [id]);
}
