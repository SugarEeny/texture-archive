// 青空文庫のルビ記法（｜基底《ルビ》 / 漢字連《ルビ》）の行内パース
// ルビの読みは正準形（オフセット空間）に含めない

import type { DocRuby } from '../documentModel';

// 基底になれる漢字連続: 踊り字等 + CJK統合漢字（拡張A含む）+ 互換漢字 + 拡張B以降
const KANJI_RUN_RE = /[々〆ヶ仝〇〻㐀-鿿豈-﫿\u{20000}-\u{2FFFD}]+$/u;

export function parseRubyText(line: string): { text: string; rubies: DocRuby[] } {
  const rubies: DocRuby[] = [];
  let out = '';
  let last = 0;
  for (const m of line.matchAll(/《([^《》]*)》/g)) {
    const index = m.index ?? 0;
    // 基底の探索範囲は直前の《》以降に限る（前のルビ基底と連結して誤判定しないため）
    const chunk = line.slice(last, index);
    const base = findRubyBase(chunk);
    if (base) {
      out += chunk.slice(0, base.chunkStart) + base.text;
      rubies.push({ start: out.length - base.text.length, end: out.length, ruby: m[1] });
    } else {
      out += chunk + m[0];
    }
    last = index + m[0].length;
  }
  out += line.slice(last);
  return { text: out, rubies };
}

/** chunk 末尾からルビ基底を探す。｜/| 明示指定を優先し、なければ漢字連続 */
function findRubyBase(chunk: string): { chunkStart: number; text: string } | null {
  const barIdx = Math.max(chunk.lastIndexOf('｜'), chunk.lastIndexOf('|'));
  if (barIdx >= 0) {
    const baseText = chunk.slice(barIdx + 1);
    return baseText ? { chunkStart: barIdx, text: baseText } : null;
  }
  const m = KANJI_RUN_RE.exec(chunk);
  return m && m[0] ? { chunkStart: m.index, text: m[0] } : null;
}
