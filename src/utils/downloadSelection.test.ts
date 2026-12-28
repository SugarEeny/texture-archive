import { describe, it, expect } from 'vitest';
import { buildSelectionParam, countSelectedFiles } from './downloadSelection';
import { parseSelection } from '../../server/helpers/download/downloadSelection';

describe('countSelectedFiles', () => {
  it('選択したファイル数を作品をまたいで数える', () => {
    const state = new Map([
      [1, new Set([0, 1])],
      [2, new Set([0])]
    ]);

    expect(countSelectedFiles(state)).toBe(3);
  });

  it('空の選択は0件', () => {
    expect(countSelectedFiles(new Map())).toBe(0);
  });
});

describe('buildSelectionParam', () => {
  it('全ファイル選択は * に畳む', () => {
    const state = new Map([[1, new Set([0, 1, 2])]]);
    const totals = new Map([[1, 3]]);

    expect(buildSelectionParam(state, totals)).toBe('1:*');
  });

  it('連番は範囲に圧縮する', () => {
    const state = new Map([[1, new Set([0, 1, 2, 3, 7])]]);
    const totals = new Map([[1, 10]]);

    expect(buildSelectionParam(state, totals)).toBe('1:0-3,7');
  });

  it('飛び飛びの指定はカンマ区切りにする', () => {
    const state = new Map([[1, new Set([0, 2, 4])]]);
    const totals = new Map([[1, 10]]);

    expect(buildSelectionParam(state, totals)).toBe('1:0,2,4');
  });

  it('順序が乱れていても昇順で組み立てる', () => {
    const state = new Map([[1, new Set([4, 0, 2])]]);
    const totals = new Map([[1, 10]]);

    expect(buildSelectionParam(state, totals)).toBe('1:0,2,4');
  });

  it('複数作品は | で連結し、Map の順序を保つ', () => {
    const state = new Map([
      [1, new Set([0])],
      [2, new Set([0, 1])]
    ]);
    const totals = new Map([
      [1, 3],
      [2, 2]
    ]);

    expect(buildSelectionParam(state, totals)).toBe('1:0|2:*');
  });

  it('選択が空の作品は含めない', () => {
    const state = new Map([
      [1, new Set<number>()],
      [2, new Set([0])]
    ]);
    const totals = new Map([
      [1, 3],
      [2, 1]
    ]);

    expect(buildSelectionParam(state, totals)).toBe('2:*');
  });

  it('何も選ばれていなければ空文字を返す', () => {
    expect(buildSelectionParam(new Map([[1, new Set<number>()]]), new Map([[1, 3]]))).toBe('');
  });
});

describe('サーバー側の parseSelection との往復', () => {
  // 組み立てと解析は別ファイルなので、書式がずれると本番でだけ壊れる
  it.each([
    ['全選択', new Map([[1, new Set([0, 1, 2])]]), new Map([[1, 3]])],
    ['連番と単体の混在', new Map([[1, new Set([0, 1, 2, 3, 7])]]), new Map([[1, 10]])],
    ['飛び飛び', new Map([[1, new Set([0, 2, 4])]]), new Map([[1, 10]])],
    [
      '複数作品',
      new Map([
        [1, new Set([0])],
        [2, new Set([0, 1])]
      ]),
      new Map([
        [1, 3],
        [2, 2]
      ])
    ]
  ])('%s', (_name, state, totals) => {
    const param = buildSelectionParam(state, totals);

    const parsed = parseSelection(param, 1);

    const restored = new Map(
      parsed.map((e) => [
        e.contentId,
        e.fileIndexes === 'all'
          ? new Set(Array.from({ length: totals.get(e.contentId) as number }, (_, i) => i))
          : new Set(e.fileIndexes)
      ])
    );
    expect(restored).toEqual(state);
  });
});
