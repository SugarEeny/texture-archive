// 1行分の行内処理: 外字置換 → 行頭注記（字下げ/地付き）→ ルビ → 行内注記（見出し/傍点/除去）

import type { DocDecoration, DocRuby } from '../documentModel';
import { classifyAnnotation } from './parseAnnotation';
import { replaceGaijiNotes } from './parseGaijiNote';
import { parseRubyText } from './parseRubyLine';

export interface ParsedAozoraLine {
  text: string;
  rubies: DocRuby[];
  decorations: DocDecoration[];
  headingLevel?: 1 | 2 | 3;
  lineIndent?: number;
  lineAlignEnd?: boolean;
}

export function parseAozoraLine(raw: string): ParsedAozoraLine {
  const prefix = extractLinePrefix(replaceGaijiNotes(raw));
  const { text, rubies } = parseRubyText(prefix.rest);
  return {
    ...applyInlineAnnotations(text, rubies),
    lineIndent: prefix.indent,
    lineAlignEnd: prefix.alignEnd
  };
}

/** 行頭の ［＃N字下げ］ / ［＃地付き］ プレフィックスを取り込み、残りの本文を返す */
function extractLinePrefix(line: string): { rest: string; indent?: number; alignEnd?: boolean } {
  let rest = line;
  let indent: number | undefined;
  let alignEnd: boolean | undefined;
  for (;;) {
    const m = /^［＃([^］]*)］/.exec(rest);
    if (!m) break;
    const ann = classifyAnnotation(m[1]);
    if (ann.kind === 'indentLine') indent = ann.count;
    else if (ann.kind === 'alignEndLine') alignEnd = true;
    else break;
    rest = rest.slice(m[0].length);
  }
  return { rest, indent, alignEnd };
}

/** 行内 ［＃…］ を除去しつつ見出し/傍点を反映。ルビ範囲は除去分だけ前方へシフトする */
function applyInlineAnnotations(
  text: string,
  rubies: DocRuby[]
): Pick<ParsedAozoraLine, 'text' | 'rubies' | 'decorations' | 'headingLevel'> {
  const decorations: DocDecoration[] = [];
  const removals: { pos: number; len: number }[] = [];
  let headingLevel: 1 | 2 | 3 | undefined;
  let out = '';
  let last = 0;
  for (const m of text.matchAll(/［＃([^］]*)］/g)) {
    const index = m.index ?? 0;
    out += text.slice(last, index);
    last = index + m[0].length;
    const ann = classifyAnnotation(m[1]);
    if (ann.kind === 'headingInline') headingLevel = ann.level;
    else if (ann.kind === 'emphasisDots' && out.endsWith(ann.target)) {
      decorations.push({ start: out.length - ann.target.length, end: out.length, kind: 'emphasisDots' });
    }
    removals.push({ pos: index, len: m[0].length });
  }
  out += text.slice(last);
  const shifted = rubies.map(r => {
    const shift = removals.reduce((sum, x) => (x.pos < r.start ? sum + x.len : sum), 0);
    return { ...r, start: r.start - shift, end: r.end - shift };
  });
  return { text: out, rubies: shifted, decorations, headingLevel };
}
