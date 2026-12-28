// 青空文庫注記 ［＃…］ 1個の分類器（本文からの除去・状態機械は parseAozora 側が担当）

export type AozoraAnnotation =
  | { kind: 'pageBreak' }
  | { kind: 'headingInline'; level: 1 | 2 | 3; title: string }
  | { kind: 'headingBlockStart'; level: 1 | 2 | 3 }
  | { kind: 'headingBlockEnd'; level: 1 | 2 | 3 }
  | { kind: 'indentLine'; count: number }
  | { kind: 'indentBlockStart'; count: number }
  | { kind: 'indentBlockEnd' }
  | { kind: 'alignEndLine' }
  | { kind: 'alignEndBlockStart' }
  | { kind: 'alignEndBlockEnd' }
  | { kind: 'emphasisDots'; target: string }
  | { kind: 'unsupported' };

const HEADING_LEVELS: Record<string, 1 | 2 | 3> = { 大: 1, 中: 2, 小: 3 };
const NUM = '[0-9０-９一二三四五六七八九十]+';
const INDENT_BLOCK_RE = new RegExp(`^ここから(${NUM})字下げ$`);
const INDENT_LINE_RE = new RegExp(`^(${NUM})字下げ$`);

export function classifyAnnotation(body: string): AozoraAnnotation {
  if (/^(改ページ|改丁|改見開き)$/.test(body)) return { kind: 'pageBreak' };
  let m = /^「(.+)」は([大中小])見出し$/.exec(body);
  if (m) return { kind: 'headingInline', level: HEADING_LEVELS[m[2]], title: m[1] };
  m = /^([大中小])見出し(終わり)?$/.exec(body);
  if (m) {
    const level = HEADING_LEVELS[m[1]];
    return m[2] ? { kind: 'headingBlockEnd', level } : { kind: 'headingBlockStart', level };
  }
  m = INDENT_BLOCK_RE.exec(body);
  if (m) return { kind: 'indentBlockStart', count: parseJaNumber(m[1]) };
  if (body === 'ここで字下げ終わり') return { kind: 'indentBlockEnd' };
  m = INDENT_LINE_RE.exec(body);
  if (m) return { kind: 'indentLine', count: parseJaNumber(m[1]) };
  if (body === '地付き') return { kind: 'alignEndLine' };
  if (body === 'ここから地付き') return { kind: 'alignEndBlockStart' };
  if (body === 'ここで地付き終わり') return { kind: 'alignEndBlockEnd' };
  m = /^「(.+)」に傍点$/.exec(body);
  if (m) return { kind: 'emphasisDots', target: m[1] };
  return { kind: 'unsupported' };
}

/** 字下げ量の数値化（1〜99 を想定）。算用数字・全角数字・漢数字（十N / N十M）対応 */
function parseJaNumber(s: string): number {
  if (/^[0-9０-９]+$/.test(s)) {
    return Number(s.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)));
  }
  const digits = '一二三四五六七八九';
  const tenIdx = s.indexOf('十');
  if (tenIdx < 0) return digits.indexOf(s) + 1;
  const tens = tenIdx === 0 ? 1 : digits.indexOf(s[tenIdx - 1]) + 1;
  const onesChar = s.slice(tenIdx + 1);
  return tens * 10 + (onesChar ? digits.indexOf(onesChar) + 1 : 0);
}
