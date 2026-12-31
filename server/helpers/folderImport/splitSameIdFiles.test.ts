import { describe, it, expect } from 'vitest';
import { importFileStem } from './importFileRules';
import { parseImportName } from './parseImportName';
import { splitSameIdFiles } from './splitSameIdFiles';

const ID = '98765432';

/** [件を分ける名前, バリアントの名前の案, [ファイル名, ページ番号][]] */
function split(names: string[]) {
  const files = names.map((relPath) => ({
    file: { relPath },
    parsed: parseImportName(importFileStem(relPath), () => null)
  }));
  return splitSameIdFiles(ID, files).map((set) => [
    set.key,
    set.label,
    set.files.map(({ file, page }) => [file.relPath, page])
  ]);
}

describe('splitSameIdFiles', () => {
  it('番号が重ならなければ、拡張子が違っても 1 つのまま', () => {
    expect(split(['98765432_p0.jpg', '98765432_p1.png'])).toEqual([
      [
        '',
        null,
        [
          ['98765432_p0.jpg', 0],
          ['98765432_p1.png', 1]
        ]
      ]
    ]);
  });

  it('1 枚目に番号の無い保存のしかたも、1 つのまま', () => {
    expect(split(['98765432.jpg', '98765432 (1).jpg', '98765432 (2).jpg'])).toHaveLength(1);
  });

  it('番号が重なれば拡張子で分け、多い方を主にする', () => {
    expect(split(['98765432_p0.png', '98765432_p0.jpg', '98765432_p1.jpg'])).toEqual([
      [
        '',
        'jpg',
        [
          ['98765432_p0.jpg', 0],
          ['98765432_p1.jpg', 1]
        ]
      ],
      ['png', 'png', [['98765432_p0.png', 0]]]
    ]);
  });

  it('番号の無い同じ名前も、重なりとして分ける', () => {
    expect(split(['98765432.jpg', '98765432.png']).map((s) => s[0])).toEqual(['', 'png']);
  });

  it('ID の後ろの言葉ごとに分け、言葉の前後の番号をページとして読む', () => {
    expect(
      split([
        '98765432_p0.png',
        '98765432_p0_文字なし.png',
        '98765432_p1_文字なし.png',
        '98765432_ラフ_1.png',
        '98765432_ラフ_2.png'
      ])
    ).toEqual([
      ['', null, [['98765432_p0.png', 0]]],
      [
        'ラフ',
        'ラフ',
        [
          ['98765432_ラフ_1.png', 1],
          ['98765432_ラフ_2.png', 2]
        ]
      ],
      [
        '文字なし',
        '文字なし',
        [
          ['98765432_p0_文字なし.png', 0],
          ['98765432_p1_文字なし.png', 1]
        ]
      ]
    ]);
  });

  it('版の番号（v2）はページにしない', () => {
    expect(split(['98765432.png', '98765432_v2.png'])[1]).toEqual([
      'v2',
      'v2',
      [['98765432_v2.png', null]]
    ]);
  });

  it('ID の前の言葉だけが違うときは、それを名前にする', () => {
    expect(split(['98765432_p0.png', '文字なし_98765432_p0.png'])).toEqual([
      ['', null, [['98765432_p0.png', 0]]],
      ['文字なし', '文字なし', [['文字なし_98765432_p0.png', 0]]]
    ]);
  });

  it('縮小版の印（_master1200）が付いたものを、元の画像と分ける', () => {
    expect(split(['98765432_p0.jpg', '98765432_p0_master1200.jpg'])).toEqual([
      ['', null, [['98765432_p0.jpg', 0]]],
      ['master1200', 'master1200', [['98765432_p0_master1200.jpg', 0]]]
    ]);
  });

  it('ダウンロードし直して (1) が付いたものを分ける', () => {
    expect(split(['98765432_p0.png', '98765432_p0 (1).png']).map((s) => s[1])).toEqual([
      null,
      '(1)'
    ]);
  });

  it('桁だけが違う同じ番号でも、ファイルを落とさず別の名前で分ける', () => {
    const sets = split(['98765432_1.png', '98765432_01.png', '98765432_001.png']);
    expect(sets).toHaveLength(3);
    expect(new Set(sets.map((s) => s[0])).size).toBe(3);
  });

  it('渡す順が違っても、同じ分け方になる（取り込む直前に組み直すため）', () => {
    const names = ['98765432_p0.png', '98765432_p0.jpg', '98765432_p0_文字なし.png'];
    expect(split([...names].reverse())).toEqual(split(names));
  });
});
