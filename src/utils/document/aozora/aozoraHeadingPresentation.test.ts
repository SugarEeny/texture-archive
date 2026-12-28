// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { DocBlock } from '../documentModel';
import { hasValidOffsets } from '../offsetIndex';
import { applyAozoraHeadingPresentation } from './aozoraHeadingPresentation';

function para(offset: number, text: string): DocBlock {
  return { type: 'paragraph', offset, text, rubies: [], decorations: [] };
}
function heading(offset: number, text: string, level: 1 | 2 | 3): DocBlock {
  return { type: 'heading', level, offset, text, rubies: [], decorations: [] };
}
/** パーサが生成する改ページブロック（生成時点で breakBefore を持つ） */
function pageBreak(offset: number): DocBlock {
  return { type: 'pageBreak', offset, text: '', rubies: [], decorations: [], breakBefore: true };
}

/** 正準形どおりに offset を採番したブロック列を作る */
function seq(...makers: ((offset: number) => DocBlock)[]): DocBlock[] {
  const blocks: DocBlock[] = [];
  let offset = 0;
  for (const make of makers) {
    const b = make(offset);
    blocks.push(b);
    offset = b.offset + b.text.length + 1;
  }
  return blocks;
}

describe('applyAozoraHeadingPresentation', () => {
  it('大見出しに fullPage と breakBefore を立てる', () => {
    const blocks = seq(o => heading(o, '第一章', 1));
    applyAozoraHeadingPresentation(blocks);
    expect(blocks[0]).toMatchObject({ fullPage: true, breakBefore: true });
  });

  it('中見出し・小見出しには fullPage も breakBefore も立てない', () => {
    const blocks = seq(
      o => heading(o, '第一節', 2),
      o => heading(o, '細目', 3)
    );
    applyAozoraHeadingPresentation(blocks);
    for (const block of blocks) {
      expect(block).not.toHaveProperty('fullPage');
      expect(block).not.toHaveProperty('breakBefore');
    }
  });

  it('直前に隣接する改ページの breakBefore を落とす', () => {
    const blocks = seq(
      o => para(o, '前章の終わり'),
      o => pageBreak(o),
      o => heading(o, '第一章', 1)
    );
    applyAozoraHeadingPresentation(blocks);
    expect(blocks[1].breakBefore).toBeUndefined();
    expect(blocks[2]).toMatchObject({ fullPage: true, breakBefore: true });
  });

  it('直後に隣接する改ページの breakBefore を落とす', () => {
    const blocks = seq(
      o => heading(o, '第一章', 1),
      o => pageBreak(o),
      o => para(o, '本文')
    );
    applyAozoraHeadingPresentation(blocks);
    expect(blocks[1].breakBefore).toBeUndefined();
  });

  it('改ページと大見出しの間が空行だけでも隣接とみなして落とす', () => {
    const blocks = seq(
      o => para(o, '前章の終わり'),
      o => pageBreak(o),
      o => para(o, ''),
      o => para(o, ''),
      o => heading(o, '第一章', 1),
      o => para(o, ''),
      o => pageBreak(o),
      o => para(o, '本文')
    );
    applyAozoraHeadingPresentation(blocks);
    expect(blocks[1].breakBefore).toBeUndefined();
    expect(blocks[6].breakBefore).toBeUndefined();
  });

  it('間に本文がある改ページの breakBefore は残す', () => {
    const blocks = seq(
      o => pageBreak(o),
      o => para(o, '前章の本文'),
      o => heading(o, '第一章', 1),
      o => para(o, '本文'),
      o => pageBreak(o)
    );
    applyAozoraHeadingPresentation(blocks);
    expect(blocks[0].breakBefore).toBe(true);
    expect(blocks[4].breakBefore).toBe(true);
  });

  it('改ページブロック自体は削除しない（offset がずれてしおりが壊れるため）', () => {
    const blocks = seq(
      o => pageBreak(o),
      o => heading(o, '第一章', 1),
      o => pageBreak(o),
      o => para(o, '本文')
    );
    const offsetsBefore = blocks.map(b => b.offset);
    applyAozoraHeadingPresentation(blocks);
    expect(blocks).toHaveLength(4);
    expect(blocks.map(b => b.offset)).toEqual(offsetsBefore);
    expect(hasValidOffsets(blocks)).toBe(true);
  });

  it('text / rubies / decorations を書き換えない', () => {
    const blocks = seq(o => heading(o, '第一章', 1));
    blocks[0].rubies = [{ start: 0, end: 2, ruby: 'だいいち' }];
    blocks[0].decorations = [{ start: 0, end: 1, kind: 'emphasisDots' }];
    applyAozoraHeadingPresentation(blocks);
    expect(blocks[0].text).toBe('第一章');
    expect(blocks[0].rubies).toEqual([{ start: 0, end: 2, ruby: 'だいいち' }]);
    expect(blocks[0].decorations).toEqual([{ start: 0, end: 1, kind: 'emphasisDots' }]);
  });
});
