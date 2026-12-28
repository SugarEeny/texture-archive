// 外字注記 ※［＃…］ の処理
// U+XXXX 指定があればその文字へ置換。面区点のみの場合は変換テーブルを持たないため
// ※ を残して注記だけ除去する（将来拡張: JIS 面区点→Unicode テーブル）

export function replaceGaijiNotes(line: string): string {
  return line.replace(/※［＃([^］]*)］/g, (_, body: string) => {
    const m = /U\+([0-9A-Fa-f]{4,6})/.exec(body);
    return m ? String.fromCodePoint(parseInt(m[1], 16)) : '※';
  });
}
