// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { classifyAnnotation } from './parseAnnotation';

describe('classifyAnnotation', () => {
  it('改ページ / 改丁 / 改見開き は pageBreak', () => {
    expect(classifyAnnotation('改ページ')).toEqual({ kind: 'pageBreak' });
    expect(classifyAnnotation('改丁')).toEqual({ kind: 'pageBreak' });
    expect(classifyAnnotation('改見開き')).toEqual({ kind: 'pageBreak' });
  });

  it('見出し行内形式（「X」は大|中|小見出し）を heading level に分類する', () => {
    expect(classifyAnnotation('「第一章」は大見出し')).toEqual({
      kind: 'headingInline',
      level: 1,
      title: '第一章'
    });
    expect(classifyAnnotation('「第一節」は中見出し')).toEqual({
      kind: 'headingInline',
      level: 2,
      title: '第一節'
    });
    expect(classifyAnnotation('「細目」は小見出し')).toEqual({
      kind: 'headingInline',
      level: 3,
      title: '細目'
    });
  });

  it('見出しブロック形式（大見出し〜大見出し終わり等）を分類する', () => {
    expect(classifyAnnotation('大見出し')).toEqual({ kind: 'headingBlockStart', level: 1 });
    expect(classifyAnnotation('中見出し')).toEqual({ kind: 'headingBlockStart', level: 2 });
    expect(classifyAnnotation('小見出し')).toEqual({ kind: 'headingBlockStart', level: 3 });
    expect(classifyAnnotation('大見出し終わり')).toEqual({ kind: 'headingBlockEnd', level: 1 });
    expect(classifyAnnotation('小見出し終わり')).toEqual({ kind: 'headingBlockEnd', level: 3 });
  });

  it('字下げ行形式（N字下げ）は漢数字・算用数字・全角数字に対応する', () => {
    expect(classifyAnnotation('2字下げ')).toEqual({ kind: 'indentLine', count: 2 });
    expect(classifyAnnotation('３字下げ')).toEqual({ kind: 'indentLine', count: 3 });
    expect(classifyAnnotation('十字下げ')).toEqual({ kind: 'indentLine', count: 10 });
    expect(classifyAnnotation('十五字下げ')).toEqual({ kind: 'indentLine', count: 15 });
    expect(classifyAnnotation('二十三字下げ')).toEqual({ kind: 'indentLine', count: 23 });
  });

  it('字下げブロック形式（ここからN字下げ / ここで字下げ終わり）を分類する', () => {
    expect(classifyAnnotation('ここから２字下げ')).toEqual({
      kind: 'indentBlockStart',
      count: 2
    });
    expect(classifyAnnotation('ここで字下げ終わり')).toEqual({ kind: 'indentBlockEnd' });
  });

  it('地付き（行形式 / ブロック形式）を分類する', () => {
    expect(classifyAnnotation('地付き')).toEqual({ kind: 'alignEndLine' });
    expect(classifyAnnotation('ここから地付き')).toEqual({ kind: 'alignEndBlockStart' });
    expect(classifyAnnotation('ここで地付き終わり')).toEqual({ kind: 'alignEndBlockEnd' });
  });

  it('「X」に傍点 は emphasisDots', () => {
    expect(classifyAnnotation('「重要」に傍点')).toEqual({
      kind: 'emphasisDots',
      target: '重要'
    });
  });

  it('未対応の注記は unsupported', () => {
    expect(classifyAnnotation('横組み')).toEqual({ kind: 'unsupported' });
    expect(classifyAnnotation('ここからキャプション')).toEqual({ kind: 'unsupported' });
    expect(classifyAnnotation('「太字」は太字')).toEqual({ kind: 'unsupported' });
  });
});
