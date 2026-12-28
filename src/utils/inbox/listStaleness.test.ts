import { describe, expect, it } from 'vitest';
import {
  FRESH_LIST_STALENESS,
  listStalenessReducer as reduce,
  staleMessage,
  type ListStaleness
} from './listStaleness';

const stale = (baseline: number | null): ListStaleness => ({ kind: 'stale', baseline });

describe('listStalenessReducer', () => {
  it('fresh で他人の合図 → 受けた瞬間の件数を baseline に stale', () => {
    expect(reduce(FRESH_LIST_STALENESS, { type: 'others', snapshot: 5 })).toEqual(stale(5));
  });
  it('stale で他人の合図 → そのまま', () => {
    const s = stale(3);
    expect(reduce(s, { type: 'others', snapshot: 9 })).toBe(s);
  });
  it('refreshed で fresh に戻る', () => {
    expect(reduce(stale(1), { type: 'refreshed' })).toEqual(FRESH_LIST_STALENESS);
  });
  it('restore で指定の状態へ戻る', () => {
    expect(reduce(FRESH_LIST_STALENESS, { type: 'restore', state: stale(2) })).toEqual(stale(2));
  });
});

describe('staleMessage', () => {
  it('増えていれば件数を出す', () => {
    expect(staleMessage(3, 5)).toBe('新しく 2 件届きました');
  });
  it('0・負・null は件数を出さない', () => {
    expect(staleMessage(3, 3)).toBe('一覧が更新されています');
    expect(staleMessage(5, 3)).toBe('一覧が更新されています');
    expect(staleMessage(null, 3)).toBe('一覧が更新されています');
    expect(staleMessage(3, null)).toBe('一覧が更新されています');
  });
});
