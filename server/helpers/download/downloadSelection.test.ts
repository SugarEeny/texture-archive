import { describe, it, expect } from 'vitest';
import { MAX_DOWNLOAD_FILES, parseSelection } from './downloadSelection';

describe('parseSelection', () => {
  it('items 省略時は root 作品の全ファイルを対象にする', () => {
    expect(parseSelection(undefined, 123)).toEqual([{ contentId: 123, fileIndexes: 'all' }]);
  });

  it('* はその作品の全ファイルを意味する', () => {
    expect(parseSelection('456:*', 123)).toEqual([{ contentId: 456, fileIndexes: 'all' }]);
  });

  it('範囲と単体の指定を展開する', () => {
    expect(parseSelection('456:0-3,7', 123)).toEqual([
      { contentId: 456, fileIndexes: [0, 1, 2, 3, 7] }
    ]);
  });

  it('複数作品を | で連結できる', () => {
    expect(parseSelection('123:*|456:2', 123)).toEqual([
      { contentId: 123, fileIndexes: 'all' },
      { contentId: 456, fileIndexes: [2] }
    ]);
  });

  // URL に直接乗る値なので、想定外の文字列は全て 400 に倒して先へ進ませない
  it.each([
    ['作品IDが数値でない', 'abc:*'],
    ['区切りがない', '123'],
    ['添字が空', '123:'],
    ['添字が数値でない', '123:x'],
    ['添字が負', '123:-1'],
    ['範囲が降順', '123:5-2'],
    ['作品IDが0', '0:*'],
    ['空の要素が混ざる', '123:*||456:*']
  ])('%s 場合は 400 を投げる', (_name, items) => {
    expect(() => parseSelection(items, 123)).toThrow(expect.objectContaining({ status: 400 }));
  });

  it('上限ちょうどの指定は通す', () => {
    const entry = parseSelection(`123:0-${MAX_DOWNLOAD_FILES - 1}`, 123)[0];

    expect(entry.fileIndexes).toHaveLength(MAX_DOWNLOAD_FILES);
  });

  it('上限を超える範囲指定は展開せずに 400 を投げる', () => {
    // 0-99999 のような指定でメモリを食わせられないようにする
    expect(() => parseSelection(`123:0-${MAX_DOWNLOAD_FILES}`, 123)).toThrow(
      expect.objectContaining({ status: 400 })
    );
  });

  it('作品をまたいだ合計でも上限を数える', () => {
    const half = MAX_DOWNLOAD_FILES / 2;

    expect(() => parseSelection(`123:0-${half}|456:0-${half}`, 123)).toThrow(
      expect.objectContaining({ status: 400 })
    );
  });
});
