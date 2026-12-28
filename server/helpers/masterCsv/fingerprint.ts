import { createHash } from 'node:crypto';
import type { MasterCsvDb, MasterCsvKind } from './kind';

/**
 * 下見と取り込みの間に、CSV が名指しした行が別経路で変わっていないかを見るための指紋。
 *
 * **母集団は「CSV が id 列で名指しした既存行」だけ。** 全件にすると実用にならない —
 * `tagResolver` は作品を保存するたびに未知の名前のタグを自動作成するので、
 * 無関係なタグが 1 件増えただけで取り込みが 409 になってしまう。
 *
 * 値は種目の `exportRows`（＝書き出しと同じ 1 本）から作る。別に組むと、
 * 「書き出しでは同じに見えるのに指紋だけ変わる」というずれが生まれる。
 * 行は JSON にして流す（区切り文字を決める必要が無く、値との衝突が原理的に起きない）。
 */
export async function computeBaseline(
  kind: MasterCsvKind,
  db: MasterCsvDb,
  touchedIds: readonly number[]
): Promise<string> {
  const hash = createHash('sha256');
  if (touchedIds.length > 0) {
    const wanted = new Set(touchedIds.map(String));
    const keyIndex = kind.columns.findIndex((c) => c.role === 'key');
    const [, ...rows] = await kind.exportRows(db);
    const picked = rows
      .filter((row) => wanted.has(row[keyIndex] ?? ''))
      .sort((a, b) => Number(a[keyIndex]) - Number(b[keyIndex]));
    hash.update(JSON.stringify(picked));
  }
  return hash.digest('hex');
}
