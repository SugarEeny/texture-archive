// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { rankPlanTiers } from './rankPlanTiers';

const e = (rowId: number, fee: number, position: number, platformId = 1) => ({
  rowId,
  fee,
  position,
  platformId
});

describe('rankPlanTiers', () => {
  it('月額の高い順に 1, 2, 3…', () => {
    const r = rankPlanTiers([e(1, 300, 0), e(2, 1000, 1), e(3, 500, 2)]);
    expect([r.get(2), r.get(3), r.get(1)]).toEqual([1, 2, 3]);
  });

  it('同額は position → platformId → 行 id の順', () => {
    const r = rankPlanTiers([e(4, 500, 1, 1), e(3, 500, 0, 2), e(2, 500, 0, 1), e(1, 500, 0, 1)]);
    // position 0 の中で platformId 1 の 1, 2、次に platformId 2 の 3、position 1 の 4
    expect([r.get(1), r.get(2), r.get(3), r.get(4)]).toEqual([1, 2, 3, 4]);
  });

  it('空なら空', () => {
    expect(rankPlanTiers([]).size).toBe(0);
  });
});
