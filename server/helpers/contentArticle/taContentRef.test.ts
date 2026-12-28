// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { buildTaRefUrl } from './taContentRef';
// 描画側の読み取り（フロント）。純関数のみで、書式の食い違いをここで捕まえる
import { parseTaRef } from '../../../src/utils/markdown/taRef';

describe('buildTaRefUrl', () => {
  it('書式を文字列で固定する', () => {
    expect(buildTaRefUrl({ kind: 'page', page: 3 })).toBe('ta:page/3');
    expect(buildTaRefUrl({ kind: 'file', fileIndex: 0 })).toBe('ta:file/0');
    expect(buildTaRefUrl({ kind: 'page', page: 2 }, 5)).toBe('ta:content/5/page/2');
    expect(buildTaRefUrl({ kind: 'file', fileIndex: 7 }, 5)).toBe('ta:content/5/file/7');
  });

  it('フロントの parseTaRef と往復する（組み立てた URL をそのまま読める）', () => {
    expect(parseTaRef(buildTaRefUrl({ kind: 'page', page: 3 }))).toEqual({ kind: 'page', page: 3 });
    expect(parseTaRef(buildTaRefUrl({ kind: 'file', fileIndex: 0 }))).toEqual({
      kind: 'file',
      fileIndex: 0
    });
    expect(parseTaRef(buildTaRefUrl({ kind: 'page', page: 2 }, 5))).toEqual({
      kind: 'content',
      contentId: 5,
      inner: { kind: 'page', page: 2 }
    });
    expect(parseTaRef(buildTaRefUrl({ kind: 'file', fileIndex: 7 }, 5))).toEqual({
      kind: 'content',
      contentId: 5,
      inner: { kind: 'file', fileIndex: 7 }
    });
  });
});
