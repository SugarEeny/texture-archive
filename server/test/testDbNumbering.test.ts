// @vitest-environment node
import { describe, it, expect } from 'vitest';
import path from 'path';
import {
  extractTestDbNumbers,
  findDuplicateTestDbs,
  nextTestDbNumber,
  scanTestDbUsages,
  SHARED_TEST_DBS
} from './testDbNumbering';

describe('extractTestDbNumbers', () => {
  it('文字列の中の testN.db だけを拾う', () => {
    const src = [
      "const p = path.resolve(__dirname, '../../prisma/test12.db');",
      'const db = createTestDb("test7.db");',
      'const url = `file:${dir}/test300.db`;'
    ].join('\n');
    expect(extractTestDbNumbers(src)).toEqual([7, 12, 300]);
  });

  it('コメントの中の名前は拾わない（過去の移動元を書いた注記で誤検出しないため）', () => {
    const src = '// 過去に test2.db から逃がした\nconst p = "/x/test3.db";';
    expect(extractTestDbNumbers(src)).toEqual([3]);
  });

  it('共有の test.db と同じファイル内の重複は数えない', () => {
    expect(extractTestDbNumbers("'test.db' 'test5.db' 'test5.db'")).toEqual([5]);
  });
});

describe('findDuplicateTestDbs', () => {
  it('2 ファイル以上が使う番号を返し、例外リストの番号は除く', () => {
    const usages = new Map([
      ['a.test.ts', [1, 2]],
      ['b.test.ts', [2]],
      ['c.test.ts', [3]],
      ['d.test.ts', [3]]
    ]);
    expect(findDuplicateTestDbs(usages, new Set([3]))).toEqual([
      { num: 2, files: ['a.test.ts', 'b.test.ts'] }
    ]);
  });
});

describe('nextTestDbNumber', () => {
  it('使われている最大の番号 + 1', () => {
    expect(
      nextTestDbNumber(
        new Map([
          ['a', [3, 40]],
          ['b', [12]]
        ])
      )
    ).toBe(41);
  });

  it('1 つも無ければ 2（test.db の次）', () => {
    expect(nextTestDbNumber(new Map())).toBe(2);
  });
});

describe('リポジトリのテスト DB の番号', () => {
  const root = path.resolve(__dirname, '../..');
  const usages = scanTestDbUsages(root);

  it('専用 DB の番号が 2 ファイル以上で重なっていない（重なると互いの deleteMany で行を消し合う）', () => {
    const dups = findDuplicateTestDbs(usages, SHARED_TEST_DBS);
    // 落ちたら `npm run test:db:next` で空き番号を採り、後から足した方を移す
    expect(dups).toEqual([]);
  });

  it('例外リストの番号は今も実際に共有されている（不要になった例外を残さない）', () => {
    for (const num of SHARED_TEST_DBS.keys()) {
      const files = [...usages].filter(([, nums]) => nums.includes(num));
      expect(files.length, `test${num}.db`).toBeGreaterThan(1);
    }
  });
});
