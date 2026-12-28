/** 書き出しの改行。`excel` は CRLF、`plain` は LF（→ helpers/masterCsv/exportProfile.ts） */
export type CsvEol = '\r\n' | '\n';

/**
 * CSV を組み立てる。
 *
 * **全セルを常に引用する。** 「必要なときだけ引用する」と、値が変わっていないのに
 * 引用の有無だけが変わったファイルが生まれ、世代間の diff が読めなくなる。
 * 分岐が消えることでバイト列が入力から決定的になる利点の方が大きい。
 *
 * 不変条件: セル値に `\r` を含めてはならない（`parseCsv` はセル内の CR/CRLF を `\n` に
 * 揃えるので、`\r` を書き出すと**無編集の往復で差分が出る**）。値を作る側
 * （`tagToCells` 等）が正規化する責任を持つ。
 */
export function formatCsv(rows: readonly (readonly string[])[], options: { eol: CsvEol }): string {
  const lines = rows.map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(','));
  return lines.length === 0 ? '' : `${lines.join(options.eol)}${options.eol}`;
}
