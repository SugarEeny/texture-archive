import type { PrismaClient } from './prismaClient';
import { toMatchKey } from './matchKey';

/**
 * 照合キー（`*_key` の影の列）の埋め戻しと自己修復。
 *
 * 列の追加前から居る行（NULL）、キーの定義を変えた後の古い行、DB 復元で持ち込まれた
 * 古い世代の行を、`toMatchKey(元の列)` と食い違うものだけ直す。冪等で、2 回目は 0 件。
 *
 * 定義表は `matchKeyColumns.ts` と内容が重なるが、今は依存せずここに持つ。
 * テーブル名・列名は下の定数だけから組む（ユーザー入力ではない）ので Unsafe API を使い、
 * 値は必ずバインドする。
 */
const TARGETS: ReadonlyArray<{ table: string; source: string; key: string }> = [
  { table: 'contents', source: 'title', key: 'title_key' },
  { table: 'creators', source: 'name', key: 'name_key' },
  { table: 'creator_aliases', source: 'name', key: 'name_key' },
  { table: 'publishers', source: 'name', key: 'name_key' },
  { table: 'publishers', source: 'name_reading', key: 'name_reading_key' },
  { table: 'publisher_aliases', source: 'name', key: 'name_key' },
  { table: 'series', source: 'title', key: 'title_key' },
  { table: 'series_aliases', source: 'name', key: 'name_key' },
  { table: 'tags', source: 'title', key: 'title_key' },
  { table: 'tag_aliases', source: 'name', key: 'name_key' },
  { table: 'platforms', source: 'name', key: 'name_key' }
];

interface Row {
  rid: number | bigint;
  src: string | null;
  k: string | null;
}

/** 直した行数の合計を返す。更新は 1 テーブル 1 トランザクション（1 行ごとの自動コミットを避ける） */
export async function reconcileMatchKeys(db: PrismaClient): Promise<number> {
  let fixed = 0;
  for (const { table, source, key } of TARGETS) {
    const rows = await db.$queryRawUnsafe<Row[]>(
      `SELECT rowid AS rid, ${source} AS src, ${key} AS k FROM ${table}`
    );
    // 元の列が NULL なのにキーが残る行も直す（期待値は NULL）
    const expected = (src: string | null) => (src === null ? null : toMatchKey(src));
    const stale = rows.filter((r) => expected(r.src) !== r.k);
    if (stale.length === 0) continue;

    const sql = `UPDATE ${table} SET ${key} = ? WHERE rowid = ?`;
    await db.$transaction(
      async (tx) => {
        for (const r of stale) await tx.$executeRawUnsafe(sql, expected(r.src), r.rid);
      },
      { timeout: 120_000, maxWait: 120_000 }
    );
    fixed += stale.length;
  }
  return fixed;
}
