// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { rankCandidates } from './rankCandidates';

const AT = (iso: string): Date => new Date(iso);

describe('rankCandidates 基本', () => {
  it('幹が完全一致した候補を score 1 で返す', () => {
    const rows = [{ id: 1, stem: 'onepiece', createdAt: AT('2026-01-01T00:00:00Z') }];
    expect(rankCandidates('onepiece', rows)).toEqual([{ id: 1, score: 1 }]);
  });

  it('閾値 0.6 未満の候補は除外する（あいう vs あいえ = 0.5）', () => {
    const rows = [{ id: 1, stem: 'あいえ', createdAt: AT('2026-01-01T00:00:00Z') }];
    expect(rankCandidates('あいう', rows)).toEqual([]);
  });
});

describe('rankCandidates 並び順', () => {
  it('score 降順に並べる', () => {
    const rows = [
      // createdAt は「日付順に並べたら別の順になる」ように置いて、score 優先を確かめる
      { id: 1, stem: 'あいうえか', createdAt: AT('2026-03-01T00:00:00Z') }, // 0.75
      { id: 2, stem: 'あいうえお', createdAt: AT('2026-02-01T00:00:00Z') }, // 1
      { id: 3, stem: 'あいうえ', createdAt: AT('2026-01-01T00:00:00Z') } // 6/7
    ];
    expect(rankCandidates('あいうえお', rows).map((row) => row.id)).toEqual([2, 3, 1]);
  });

  it('同点は createdAt 降順（新しい方が先）', () => {
    const rows = [
      { id: 10, stem: 'onepiece', createdAt: AT('2026-01-01T00:00:00Z') },
      { id: 11, stem: 'onepiece', createdAt: AT('2026-05-01T00:00:00Z') },
      { id: 12, stem: 'onepiece', createdAt: AT('2026-03-01T00:00:00Z') }
    ];
    expect(rankCandidates('onepiece', rows).map((row) => row.id)).toEqual([11, 12, 10]);
  });

  it('createdAt も同じなら id 降順', () => {
    const same = AT('2026-01-01T00:00:00Z');
    const rows = [
      { id: 20, stem: 'onepiece', createdAt: same },
      { id: 21, stem: 'onepiece', createdAt: same },
      { id: 22, stem: 'onepiece', createdAt: same }
    ];
    expect(rankCandidates('onepiece', rows).map((row) => row.id)).toEqual([22, 21, 20]);
  });
});

/** 同点の候補を n 件（id = 1..n、createdAt は id が大きいほど新しい）作る */
const sameStemRows = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    stem: 'onepiece',
    createdAt: new Date(2026, 0, index + 1)
  }));

describe('rankCandidates limit', () => {
  it('既定は 3 件', () => {
    expect(rankCandidates('onepiece', sameStemRows(6))).toHaveLength(3);
  });

  it('上限 5 件にクランプする', () => {
    expect(rankCandidates('onepiece', sameStemRows(8), 10)).toHaveLength(5);
  });

  it('1 未満は 1 件にクランプする', () => {
    expect(rankCandidates('onepiece', sameStemRows(4), 0)).toHaveLength(1);
    expect(rankCandidates('onepiece', sameStemRows(4), -3)).toHaveLength(1);
  });

  it('範囲内の指定はそのまま使う', () => {
    expect(rankCandidates('onepiece', sameStemRows(8), 4)).toHaveLength(4);
  });

  it('切り落としは並べ替えた後に行う（入力の最後にある最良候補が残る）', () => {
    const rows = [
      { id: 1, stem: 'あいうえか', createdAt: AT('2026-01-01T00:00:00Z') }, // 0.75
      { id: 2, stem: 'あいうえお', createdAt: AT('2026-01-01T00:00:00Z') } // 1
    ];
    expect(rankCandidates('あいうえお', rows, 1)).toEqual([{ id: 2, score: 1 }]);
  });
});

describe('rankCandidates 空クエリ', () => {
  it('クエリの幹が空なら常に空配列', () => {
    const rows = [
      { id: 1, stem: 'onepiece', createdAt: AT('2026-01-01T00:00:00Z') },
      { id: 2, stem: '', createdAt: AT('2026-01-01T00:00:00Z') }
    ];
    expect(rankCandidates('', rows)).toEqual([]);
  });
});
