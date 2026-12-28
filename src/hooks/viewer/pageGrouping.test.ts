import { describe, it, expect } from 'vitest';
import {
  buildPageGroups,
  findGroupByPage,
  groupHead,
  getGroupPages,
  orderPagesForDisplay,
  formatPageLabel
} from './pageGrouping';
import type { PageGroup, PageMeta } from './pageGrouping';

// helper: wide set を持つ metas 配列を生成
function metas(totalPages: number, widePages: number[] = []): PageMeta[] {
  return Array.from({ length: totalPages }, (_, i) => ({
    page: i + 1,
    isWide: widePages.includes(i + 1)
  }));
}

describe('buildPageGroups', () => {
  describe('single layout → 全ページ single', () => {
    it('wide なし', () => {
      const groups = buildPageGroups(4, metas(4), 'single');
      expect(groups).toHaveLength(4);
      groups.forEach((g, i) => {
        expect(g.kind).toBe('single');
        if (g.kind === 'single') expect(g.page).toBe(i + 1);
      });
    });
    it('wide があっても single モードでは全 single', () => {
      const groups = buildPageGroups(4, metas(4, [2, 3]), 'single');
      expect(groups).toHaveLength(4);
      groups.forEach((g) => expect(g.kind).toBe('single'));
    });
    it('metas=null でも全 single', () => {
      const groups = buildPageGroups(3, null, 'single');
      expect(groups).toHaveLength(3);
      groups.forEach((g) => expect(g.kind).toBe('single'));
    });
  });

  describe('spread layout / wide なし (metas=null フォールバック含む)', () => {
    it('4 ページ (wide なし) → [1], [2,3], [4]', () => {
      const groups = buildPageGroups(4, metas(4), 'spread');
      expect(groups).toHaveLength(3);
      expect(groups[0]).toEqual({ kind: 'single', page: 1 });
      expect(groups[1]).toEqual({ kind: 'pair', right: 2, left: 3 });
      expect(groups[2]).toEqual({ kind: 'single', page: 4 });
    });
    it('5 ページ (wide なし) → [1], [2,3], [4,5]', () => {
      const groups = buildPageGroups(5, metas(5), 'spread');
      expect(groups).toHaveLength(3);
      expect(groups[0]).toEqual({ kind: 'single', page: 1 });
      expect(groups[1]).toEqual({ kind: 'pair', right: 2, left: 3 });
      expect(groups[2]).toEqual({ kind: 'pair', right: 4, left: 5 });
    });
    it('metas=null → 全 narrow 扱い (wide なしと同じ)', () => {
      const withNull = buildPageGroups(4, null, 'spread');
      const withNone = buildPageGroups(4, metas(4), 'spread');
      expect(withNull).toEqual(withNone);
    });
    it('1 ページのみ → [1]', () => {
      const groups = buildPageGroups(1, metas(1), 'spread');
      expect(groups).toEqual([{ kind: 'single', page: 1 }]);
    });
  });

  describe('spread layout / wide ページあり', () => {
    it('[N,N,W,N,N,N,N,N] (8p, p3=wide) → [1],[2],[3],[4,5],[6,7],[8]', () => {
      const groups = buildPageGroups(8, metas(8, [3]), 'spread');
      expect(groups).toHaveLength(6);
      expect(groups[0]).toEqual({ kind: 'single', page: 1 });
      expect(groups[1]).toEqual({ kind: 'single', page: 2 });
      expect(groups[2]).toEqual({ kind: 'single', page: 3 });
      expect(groups[3]).toEqual({ kind: 'pair', right: 4, left: 5 });
      expect(groups[4]).toEqual({ kind: 'pair', right: 6, left: 7 });
      expect(groups[5]).toEqual({ kind: 'single', page: 8 });
    });
    it('連続 wide [N,W,W,N] → [1],[2],[3],[4]', () => {
      const groups = buildPageGroups(4, metas(4, [2, 3]), 'spread');
      expect(groups).toHaveLength(4);
      groups.forEach((g) => expect(g.kind).toBe('single'));
    });
    it('偶数末尾 wide [N,N,N,W] (4p) → [1],[2,3],[4]', () => {
      const groups = buildPageGroups(4, metas(4, [4]), 'spread');
      expect(groups).toHaveLength(3);
      expect(groups[0]).toEqual({ kind: 'single', page: 1 });
      expect(groups[1]).toEqual({ kind: 'pair', right: 2, left: 3 });
      expect(groups[2]).toEqual({ kind: 'single', page: 4 });
    });
    it('p2=wide → [1],[2],[3,4],...', () => {
      const groups = buildPageGroups(5, metas(5, [2]), 'spread');
      expect(groups[0]).toEqual({ kind: 'single', page: 1 });
      expect(groups[1]).toEqual({ kind: 'single', page: 2 });
      expect(groups[2]).toEqual({ kind: 'pair', right: 3, left: 4 });
      expect(groups[3]).toEqual({ kind: 'single', page: 5 });
    });
  });
});

describe('findGroupByPage', () => {
  const groups: PageGroup[] = [
    { kind: 'single', page: 1 },
    { kind: 'pair', right: 2, left: 3 },
    { kind: 'single', page: 4 }
  ];

  it('p=1 → index 0', () => {
    const { index } = findGroupByPage(groups, 1);
    expect(index).toBe(0);
  });
  it('p=2 (pair right) → index 1', () => {
    const { index } = findGroupByPage(groups, 2);
    expect(index).toBe(1);
  });
  it('p=3 (pair left) → index 1', () => {
    const { index } = findGroupByPage(groups, 3);
    expect(index).toBe(1);
  });
  it('p=4 (single) → index 2', () => {
    const { index } = findGroupByPage(groups, 4);
    expect(index).toBe(2);
  });
  it('p=99 (範囲外) → 最後の group', () => {
    const { index } = findGroupByPage(groups, 99);
    expect(index).toBe(groups.length - 1);
  });
  it('p=0 (範囲外) → index 0', () => {
    const { index } = findGroupByPage(groups, 0);
    expect(index).toBe(0);
  });
});

describe('groupHead', () => {
  it('single → page をそのまま返す', () => {
    expect(groupHead({ kind: 'single', page: 5 })).toBe(5);
  });
  it('pair → right (小) を返す', () => {
    expect(groupHead({ kind: 'pair', right: 4, left: 5 })).toBe(4);
  });
});

describe('getGroupPages', () => {
  it('single → [page]', () => {
    expect(getGroupPages({ kind: 'single', page: 7 })).toEqual([7]);
  });
  it('pair → [right, left]', () => {
    expect(getGroupPages({ kind: 'pair', right: 4, left: 5 })).toEqual([4, 5]);
  });
});

describe('orderPagesForDisplay', () => {
  it('ltr: 順序を維持する', () => {
    expect(orderPagesForDisplay([2, 3], 'ltr')).toEqual([2, 3]);
  });
  it('ttb: 順序を維持する', () => {
    expect(orderPagesForDisplay([2, 3], 'ttb')).toEqual([2, 3]);
  });
  it('rtl: 反転する', () => {
    expect(orderPagesForDisplay([2, 3], 'rtl')).toEqual([3, 2]);
  });
  it('単要素は反転しても変わらない', () => {
    expect(orderPagesForDisplay([5], 'rtl')).toEqual([5]);
  });
  it('入力配列を破壊しない', () => {
    const pages = [2, 3];
    orderPagesForDisplay(pages, 'rtl');
    expect(pages).toEqual([2, 3]);
  });
});

describe('formatPageLabel', () => {
  it('2ページ → "2 - 3"', () => {
    expect(formatPageLabel([2, 3])).toBe('2 - 3');
  });
  it('1ページ → "5"', () => {
    expect(formatPageLabel([5])).toBe('5');
  });
  it('rtl反転済み → "3 - 2"', () => {
    expect(formatPageLabel([3, 2])).toBe('3 - 2');
  });
});

describe('buildPageGroups / ComicInfo ヒント', () => {
  const hints = (coverPages: number, forceSingle: number[] = [], forcePair: number[] = []) => ({
    coverPages,
    forceSingle: new Set(forceSingle),
    forcePair: new Set(forcePair)
  });

  it('forceSingle のページは isWide でなくても単独になる', () => {
    // 6 ページ、ヒント無しなら [1],[2,3],[4,5],[6]
    const groups = buildPageGroups(6, metas(6), 'spread', hints(1, [4]));
    expect(groups).toEqual([
      { kind: 'single', page: 1 },
      { kind: 'pair', right: 2, left: 3 },
      { kind: 'single', page: 4 },
      { kind: 'pair', right: 5, left: 6 }
    ]);
  });

  it('forceSingle の直前のページもペアを崩す', () => {
    const groups = buildPageGroups(6, metas(6), 'spread', hints(1, [3]));
    expect(groups).toEqual([
      { kind: 'single', page: 1 },
      { kind: 'single', page: 2 },
      { kind: 'single', page: 3 },
      { kind: 'pair', right: 4, left: 5 },
      { kind: 'single', page: 6 }
    ]);
  });

  // ComicInfo は判定を追加するだけで、既存の isWide を打ち消さない
  it('isWide と forceSingle は OR 結合する', () => {
    const groups = buildPageGroups(6, metas(6, [4]), 'spread', hints(1, [6]));
    expect(groups).toEqual([
      { kind: 'single', page: 1 },
      { kind: 'pair', right: 2, left: 3 },
      { kind: 'single', page: 4 },
      { kind: 'single', page: 5 },
      { kind: 'single', page: 6 }
    ]);
  });

  it('forcePair は isWide でも見開き対象にする（wideSet から除く）', () => {
    // 6 ページ、p3 が横長（isWide）だが forcePair 指定でペアに含める
    const groups = buildPageGroups(6, metas(6, [3]), 'spread', hints(1, [], [3]));
    expect(groups).toEqual([
      { kind: 'single', page: 1 },
      { kind: 'pair', right: 2, left: 3 },
      { kind: 'pair', right: 4, left: 5 },
      { kind: 'single', page: 6 }
    ]);
  });

  it('coverPages=2 なら 1,2 が単独で 3 からペアを組む', () => {
    const groups = buildPageGroups(6, metas(6), 'spread', hints(2));
    expect(groups).toEqual([
      { kind: 'single', page: 1 },
      { kind: 'single', page: 2 },
      { kind: 'pair', right: 3, left: 4 },
      { kind: 'pair', right: 5, left: 6 }
    ]);
  });

  it('coverPages が総ページ数を超えても破綻しない', () => {
    const groups = buildPageGroups(2, metas(2), 'spread', hints(5));
    expect(groups).toEqual([
      { kind: 'single', page: 1 },
      { kind: 'single', page: 2 }
    ]);
  });

  it('single レイアウトではヒントを無視して全 single', () => {
    const groups = buildPageGroups(4, metas(4), 'single', hints(2, [3]));
    expect(groups).toHaveLength(4);
    groups.forEach((g) => expect(g.kind).toBe('single'));
  });

  it('hints=null は従来動作と一致する', () => {
    expect(buildPageGroups(6, metas(6, [4]), 'spread', null)).toEqual(
      buildPageGroups(6, metas(6, [4]), 'spread')
    );
  });
});
