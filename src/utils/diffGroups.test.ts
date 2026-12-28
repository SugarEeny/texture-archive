import { describe, it, expect } from 'vitest';
import {
  countGroupedPages,
  diffPageKey,
  findDiffGroupOf,
  groupedPagesOf,
  indexInGroup,
  neighborInGroup,
  pageRangeLabel,
  type DiffGroupLike,
  spansMultipleContents
} from './diffGroups';
import type { DiffGroupPageRef } from '../types/diffGroups';

const ref = (contentId: number, page: number): DiffGroupPageRef => ({ contentId, page });

// groupNo は欠番あり（1 が無い）でも並び自体は成立する
const groups: DiffGroupLike[] = [
  { groupNo: 0, pages: [ref(1, 3), ref(1, 4), ref(2, 1)] },
  { groupNo: 2, pages: [ref(1, 7), ref(2, 5)] }
];

describe('diffPageKey', () => {
  it('同じ contentId / page なら同じ鍵', () => {
    expect(diffPageKey(ref(1, 3))).toBe(diffPageKey(ref(1, 3)));
  });

  it('page が同じでも contentId が違えば別の鍵になる（別バリアントの同じページ番号は別物）', () => {
    expect(diffPageKey(ref(1, 3))).not.toBe(diffPageKey(ref(2, 3)));
  });
});

describe('findDiffGroupOf', () => {
  it('属するグループを返す', () => {
    expect(findDiffGroupOf(groups, 1, 3)).toBe(groups[0]);
    expect(findDiffGroupOf(groups, 2, 5)).toBe(groups[1]);
  });

  it('どのグループにも属さなければ null', () => {
    expect(findDiffGroupOf(groups, 1, 999)).toBeNull();
  });

  it('別作品の同じページ番号は別物として扱う', () => {
    // contentId 2 の page 3 はどのグループにも無い（1 の page 3 とは別物）
    expect(findDiffGroupOf(groups, 2, 3)).toBeNull();
  });
});

describe('indexInGroup', () => {
  it('グループ内の位置（0 始まり）を返す', () => {
    expect(indexInGroup(groups[0], 1, 3)).toBe(0);
    expect(indexInGroup(groups[0], 2, 1)).toBe(2);
  });

  it('属さなければ -1', () => {
    expect(indexInGroup(groups[0], 1, 999)).toBe(-1);
  });
});

describe('neighborInGroup', () => {
  it('delta=1 で次のページを返す', () => {
    expect(neighborInGroup(groups[0], 1, 3, 1)).toEqual(ref(1, 4));
  });

  it('delta=-1 で前のページを返す', () => {
    expect(neighborInGroup(groups[0], 1, 4, -1)).toEqual(ref(1, 3));
  });

  it('先頭で delta=-1 はクランプして null（循環しない）', () => {
    expect(neighborInGroup(groups[0], 1, 3, -1)).toBeNull();
  });

  it('末尾で delta=1 はクランプして null（循環しない）', () => {
    expect(neighborInGroup(groups[0], 2, 1, 1)).toBeNull();
  });

  it('グループに属さないページは null', () => {
    expect(neighborInGroup(groups[0], 1, 999, 1)).toBeNull();
  });
});

describe('groupedPagesOf', () => {
  it('その作品のグループ化されたページ番号を集める', () => {
    expect(groupedPagesOf(groups, 1)).toEqual(new Set([3, 4, 7]));
  });

  it('他の作品のページを含まない', () => {
    const pages = groupedPagesOf(groups, 1);
    expect(pages.has(1)).toBe(false); // contentId 2 の page 1
    expect(pages.has(5)).toBe(false); // contentId 2 の page 5
  });

  it('どのグループにも登場しない作品は空 Set', () => {
    expect(groupedPagesOf(groups, 999)).toEqual(new Set());
  });
});

describe('countGroupedPages', () => {
  it('全グループのページ数合計を返す', () => {
    expect(countGroupedPages(groups)).toBe(5);
  });

  it('空配列は 0', () => {
    expect(countGroupedPages([])).toBe(0);
  });
});

describe('pageRangeLabel', () => {
  it('単一メンバーの複数ページは「p.先頭〜p.末尾」（並び順に依存しない）', () => {
    expect(pageRangeLabel({ groupNo: 0, pages: [ref(1, 3), ref(1, 14)] })).toBe('p.3〜p.14');
    expect(pageRangeLabel({ groupNo: 0, pages: [ref(1, 14), ref(1, 3)] })).toBe('p.3〜p.14');
  });

  it('1 ページだけなら「p.N」', () => {
    expect(pageRangeLabel({ groupNo: 0, pages: [ref(1, 3)] })).toBe('p.3');
  });

  it('複数メンバーが混ざるなら null（ページ番号が作品ごとに違うので範囲に意味が無い）', () => {
    expect(pageRangeLabel({ groupNo: 0, pages: [ref(1, 3), ref(2, 3)] })).toBeNull();
  });

  it('空のグループは null', () => {
    expect(pageRangeLabel({ groupNo: 0, pages: [] })).toBeNull();
  });
});

describe('spansMultipleContents', () => {
  it('全ページが同じ作品なら false（家族に音声バリアントがいてもラベルは出さない）', () => {
    const groups = [
      {
        groupNo: 0,
        pages: [
          { contentId: 1, page: 1 },
          { contentId: 1, page: 2 }
        ]
      },
      {
        groupNo: 1,
        pages: [
          { contentId: 1, page: 5 },
          { contentId: 1, page: 6 }
        ]
      }
    ];
    expect(spansMultipleContents(groups)).toBe(false);
    expect(spansMultipleContents([])).toBe(false);
  });

  it('別の作品のページが 1 つでも混ざれば true', () => {
    const groups = [
      {
        groupNo: 0,
        pages: [
          { contentId: 1, page: 1 },
          { contentId: 1, page: 2 }
        ]
      },
      {
        groupNo: 1,
        pages: [
          { contentId: 1, page: 5 },
          { contentId: 2, page: 1 }
        ]
      }
    ];
    expect(spansMultipleContents(groups)).toBe(true);
  });
});
