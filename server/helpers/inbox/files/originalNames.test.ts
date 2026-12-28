// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { matchOriginalNames, parseNames } from './originalNames';

describe('parseNames', () => {
  it('JSON 配列を読み、文字列以外は null にする', () => {
    expect(parseNames('["a.mp3",null,3]')).toEqual(['a.mp3', null, null]);
  });

  it('null・壊れた JSON・配列でないものは名前なし', () => {
    expect(parseNames(null)).toEqual([]);
    expect(parseNames('{broken')).toEqual([]);
    expect(parseNames('{"a":1}')).toEqual([]);
  });
});

describe('matchOriginalNames', () => {
  it('保存名の接頭辞で対応を取る（トラック順で並び替わっても names の位置に付く）', () => {
    // 取り込みで fileIndex 0 = 0002.mp3、1 = 0001.mp3 に並び替わった
    const files = [
      { fileIndex: 0, fileName: '0002.mp3' },
      { fileIndex: 1, fileName: '0001.mp3' }
    ];
    expect(matchOriginalNames(['intro.mp3', 'verse.mp3'], files)).toEqual([
      // names の位置の順（names[0] = intro は fileIndex 1 の 0001.mp3）
      { fileIndex: 1, originalName: 'intro.mp3' },
      { fileIndex: 0, originalName: 'verse.mp3' }
    ]);
  });

  it('null の名前は飛ばす', () => {
    const files = [
      { fileIndex: 0, fileName: '0001.mp3' },
      { fileIndex: 1, fileName: '0002.mp3' }
    ];
    expect(matchOriginalNames([null, 'b.mp3'], files)).toEqual([
      { fileIndex: 1, originalName: 'b.mp3' }
    ]);
  });

  it('接頭辞の合わない行（手で足したファイル・fileName が null）は無視する', () => {
    const files = [
      { fileIndex: 0, fileName: 'cover.png' },
      { fileIndex: 1, fileName: null },
      { fileIndex: 2, fileName: '0001.mp3' }
    ];
    expect(matchOriginalNames(['a.mp3'], files)).toEqual([{ fileIndex: 2, originalName: 'a.mp3' }]);
  });

  it('names が行より長くても壊れない（対応する行の無い名前は捨てる）', () => {
    const files = [{ fileIndex: 0, fileName: '0001.mp3' }];
    expect(matchOriginalNames(['a.mp3', 'b.mp3', 'c.mp3'], files)).toEqual([
      { fileIndex: 0, originalName: 'a.mp3' }
    ]);
  });

  it('上限（500 本）を超える長さの names でも投げない', () => {
    const names = Array.from({ length: 600 }, (_, i) => `n${i}.mp3`);
    expect(() => matchOriginalNames(names, [{ fileIndex: 0, fileName: '0001.mp3' }])).not.toThrow();
  });

  it('names が空なら何も返さない', () => {
    expect(matchOriginalNames([], [{ fileIndex: 0, fileName: '0001.mp3' }])).toEqual([]);
  });
});
