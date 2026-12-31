import { describe, it, expect } from 'vitest';
import { prepareQuery, similarityTo } from '../titleCarryover/titleSimilarity';
import { SIMILARITY_THRESHOLD } from '../titleCarryover/rankCandidates';
import { createTitleSearchIndex } from './titleSearchIndex';

/** 決まった語を混ぜて、似た幹と似ていない幹の両方ができるようにする */
function makeStems(count: number): string[] {
  const words = ['星屑', '図書館', '夜空', '司書', '海辺', 'の', 'と', 'ねこ', '冒険', 'ab', 'a'];
  let seed = 7;
  const next = (max: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % max;
  };
  return Array.from({ length: count }, () =>
    Array.from({ length: 1 + next(5) }, () => words[next(words.length)]).join('')
  );
}

describe('createTitleSearchIndex', () => {
  // 数万件どうしを総当たりすると終わらないので索引で引く。結果は総当たりと同じでなければならない
  it('既存の類似度を総当たりした結果と、拾う行も値も一致する', () => {
    const stems = makeStems(300);
    const index = createTitleSearchIndex(stems);
    let hits = 0;
    for (const query of makeStems(80)) {
      const prepared = prepareQuery(query);
      const expected = stems
        .map((stem, row) => ({ row, score: similarityTo(prepared, stem) }))
        .filter((r) => r.score >= SIMILARITY_THRESHOLD);
      hits += expected.length;
      const actual = index.search(query).sort((a, b) => a.row - b.row);
      expect(actual).toEqual(expected);
    }
    expect(hits).toBeGreaterThan(100);
  });

  it('近い順に返し、同じ近さなら渡した順にする', () => {
    const index = createTitleSearchIndex(['星屑の図書室', '星屑の図書館', '星屑の図書館']);
    expect(index.search('星屑の図書館').map((r) => r.row)).toEqual([1, 2, 0]);
  });

  it('空の幹は何にも当てない', () => {
    expect(createTitleSearchIndex(['', '星屑']).search('')).toEqual([]);
  });
});
