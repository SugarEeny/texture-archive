// 青空文庫 txt → DocumentModel の組み立て役
// decode → 枠組み除去 → 行ループ（ブロック形式注記の状態機械）→ offset 採番 → toc 生成

import type { DocBlock, DocTocEntry, DocumentModel } from '../documentModel';
import { applyAozoraHeadingPresentation } from './aozoraHeadingPresentation';
import { classifyAnnotation } from './parseAnnotation';
import { decodeAozoraText } from './decodeText';
import { parseAozoraLine } from './parseAozoraLine';
import { trimAozoraFrame } from './trimAozoraFrame';

/** ブロック形式注記（ここから字下げ / 地付き / 見出し）が行をまたいで維持する状態 */
interface BlockState {
  indent?: number;
  alignEnd: boolean;
  heading?: 1 | 2 | 3;
}

export function parseAozora(data: Uint8Array): DocumentModel {
  const text = trimAozoraFrame(decodeAozoraText(data));
  const blocks: DocBlock[] = [];
  const toc: DocTocEntry[] = [];
  const state: BlockState = { alignEnd: false };
  let offset = 0;
  const push = (block: DocBlock) => {
    blocks.push(block);
    offset = block.offset + block.text.length + 1;
  };

  for (const raw of text === '' ? [] : text.split('\n')) {
    const pushPageBreak = () =>
      push({ type: 'pageBreak', offset, text: '', rubies: [], decorations: [], breakBefore: true });
    if (handleSoleAnnotationLine(raw, state, pushPageBreak)) continue;

    const parsed = parseAozoraLine(raw);
    const level = parsed.headingLevel ?? state.heading;
    if (level !== undefined) {
      toc.push({ level, title: parsed.text, offset, blockIndex: blocks.length });
      const heading: Extract<DocBlock, { type: 'heading' }> = {
        type: 'heading',
        level,
        offset,
        text: parsed.text,
        rubies: parsed.rubies,
        decorations: parsed.decorations
      };
      // 字下げは注記（行形式 ［＃N字下げ］ / ブロック形式 ［＃ここからN字下げ］）があるときだけ反映する。
      // 既定字下げを当てると注記どおりに組まれた作品の見た目が崩れるため
      const headingIndent = parsed.lineIndent ?? state.indent;
      if (headingIndent !== undefined) heading.indent = headingIndent;
      push(heading);
      continue;
    }
    const block: Extract<DocBlock, { type: 'paragraph' }> = {
      type: 'paragraph',
      offset,
      text: parsed.text,
      rubies: parsed.rubies,
      decorations: parsed.decorations
    };
    const indent = parsed.lineIndent ?? state.indent;
    if (indent !== undefined) block.indent = indent;
    if (parsed.lineAlignEnd || state.alignEnd) block.align = 'end';
    push(block);
  }

  // 見出しの描画専用フラグは前後のブロックを見る必要があるため、行ループ完了後に一括で立てる
  applyAozoraHeadingPresentation(blocks);

  const lastBlock = blocks[blocks.length - 1];
  return {
    blocks,
    totalLength: lastBlock ? lastBlock.offset + lastBlock.text.length : 0,
    toc,
    images: new Map()
  };
}

/**
 * 注記のみの行（改ページ / ブロック形式の開始・終了 / 未対応）を処理する。
 * 処理した場合 true（行はブロックを生まない or pageBreak を生む）。
 * 行内形式（字下げ/地付き/傍点等）は false を返し通常の行処理に委ねる。
 */
function handleSoleAnnotationLine(
  raw: string,
  state: BlockState,
  pushPageBreak: () => void
): boolean {
  const m = /^［＃([^］]*)］$/.exec(raw);
  if (!m) return false;
  const ann = classifyAnnotation(m[1]);
  switch (ann.kind) {
    case 'pageBreak':
      pushPageBreak();
      return true;
    case 'indentBlockStart':
      state.indent = ann.count;
      return true;
    case 'indentBlockEnd':
      state.indent = undefined;
      return true;
    case 'alignEndBlockStart':
      state.alignEnd = true;
      return true;
    case 'alignEndBlockEnd':
      state.alignEnd = false;
      return true;
    case 'headingBlockStart':
      state.heading = ann.level;
      return true;
    case 'headingBlockEnd':
      state.heading = undefined;
      return true;
    case 'unsupported':
      return true; // 本文に出さず行ごと除去（空行も残さない）
    default:
      return false;
  }
}
