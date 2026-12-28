// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { buildDiffGroups } from './buildDiffGroups';
import type { FamilyPage } from './types';

let nextContentId = 1;

function page(overrides: Partial<FamilyPage> = {}): FamilyPage {
  const id = nextContentId++;
  return {
    contentId: id,
    fileIndex: 0,
    entryIndex: 0,
    memberIndex: 0,
    pHash64: '4f4f4e4d4decbcb4',
    pHash256: 'a'.repeat(64),
    width: 1900,
    height: 1069,
    filePath: `/data/${id}.jpg`,
    fileName: `${id}.jpg`,
    ...overrides
  };
}

describe('buildDiffGroups', () => {
  it('単独ペアは 2 ページのグループ 1 つ、groupNo は 0', () => {
    const pages = [page({ entryIndex: 0 }), page({ entryIndex: 1 })];
    const groups = buildDiffGroups(pages, [{ a: 0, b: 1 }]);
    expect(groups).toHaveLength(1);
    expect(groups[0].groupNo).toBe(0);
    expect(groups[0].pages).toHaveLength(2);
  });

  it('推移律で束ねる（a-b, b-c → 3 ページ 1 グループ）', () => {
    const pages = [
      page({ entryIndex: 0 }),
      page({ entryIndex: 1 }),
      page({ entryIndex: 2 }),
      page({ entryIndex: 3 }) // 無関係な単独ページ（差分ペアに登場しない）
    ];
    const groups = buildDiffGroups(pages, [
      { a: 0, b: 1 },
      { a: 1, b: 2 }
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].pages.map((p) => p.entryIndex)).toEqual([0, 1, 2]);
  });

  it('無関係な 2 組は 2 グループになり、先頭ページの表示順に groupNo が振られる（入力順が逆でも）', () => {
    const pages = [
      page({ entryIndex: 5 }), // 0
      page({ entryIndex: 6 }), // 1
      page({ entryIndex: 0 }), // 2
      page({ entryIndex: 1 }) // 3
    ];
    // 入力の順は「後ろのページの組」が先
    const groups = buildDiffGroups(pages, [
      { a: 0, b: 1 },
      { a: 2, b: 3 }
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0].pages.map((p) => p.entryIndex)).toEqual([0, 1]);
    expect(groups[0].groupNo).toBe(0);
    expect(groups[1].pages.map((p) => p.entryIndex)).toEqual([5, 6]);
    expect(groups[1].groupNo).toBe(1);
  });

  it('本体（memberIndex 0）のページを持つグループが、子（memberIndex 1）だけのグループより先に来る', () => {
    const pages = [
      page({ memberIndex: 1, entryIndex: 0 }), // 0: 子のみのグループの片割れ
      page({ memberIndex: 1, entryIndex: 1 }), // 1
      page({ memberIndex: 0, entryIndex: 3 }), // 2: 本体を含むグループの片割れ
      page({ memberIndex: 0, entryIndex: 4 }) // 3
    ];
    const groups = buildDiffGroups(pages, [
      { a: 0, b: 1 },
      { a: 2, b: 3 }
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0].pages[0].memberIndex).toBe(0);
    expect(groups[1].pages[0].memberIndex).toBe(1);
  });

  it('同じ memberIndex 内では fileIndex → entryIndex 順に並び、entryIndex null は -1 扱い', () => {
    const pages = [
      page({ fileIndex: 1, entryIndex: 0 }), // 0
      page({ fileIndex: 0, entryIndex: null }), // 1
      page({ fileIndex: 0, entryIndex: 5 }) // 2
    ];
    const groups = buildDiffGroups(pages, [
      { a: 0, b: 1 },
      { a: 1, b: 2 }
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].pages.map((p) => [p.fileIndex, p.entryIndex])).toEqual([
      [0, null],
      [0, 5],
      [1, 0]
    ]);
  });

  it('重複ペア・逆向きペアでも同じ結果になる', () => {
    const pages = [page({ entryIndex: 0 }), page({ entryIndex: 1 })];
    const forward = buildDiffGroups(pages, [
      { a: 0, b: 1 },
      { a: 0, b: 1 }
    ]);
    const reversed = buildDiffGroups(pages, [{ a: 1, b: 0 }]);
    expect(forward).toEqual(reversed);
    expect(forward[0].pages.map((p) => p.entryIndex)).toEqual([0, 1]);
  });

  it('diffPairs が空なら []', () => {
    const pages = [page(), page()];
    expect(buildDiffGroups(pages, [])).toEqual([]);
  });

  it('DiffGroupPage はハッシュや寸法を含まない（形を固定）', () => {
    const pages = [
      page({ contentId: 10, fileIndex: 2, entryIndex: 3, memberIndex: 0 }),
      page({ contentId: 11, fileIndex: 4, entryIndex: 5, memberIndex: 1 })
    ];
    const groups = buildDiffGroups(pages, [{ a: 0, b: 1 }]);
    expect(groups[0].pages).toEqual([
      {
        contentId: 10,
        fileIndex: 2,
        entryIndex: 3,
        memberIndex: 0,
        filePath: pages[0].filePath,
        fileName: pages[0].fileName
      },
      {
        contentId: 11,
        fileIndex: 4,
        entryIndex: 5,
        memberIndex: 1,
        filePath: pages[1].filePath,
        fileName: pages[1].fileName
      }
    ]);
  });
});
