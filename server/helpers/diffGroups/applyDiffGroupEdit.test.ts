import { describe, it, expect } from 'vitest';
import { applyDiffGroupEdit } from './applyDiffGroupEdit';
import type { DiffGroup, DiffGroupPage } from './types';

/** contentId を省略できる DiffGroupPage ファクトリ。memberIndex ごとに contentId を変え、家族内の別 content を模す */
function pg(
  memberIndex: number,
  fileIndex: number,
  entryIndex: number | null,
  contentId = 1
): DiffGroupPage {
  return { contentId, fileIndex, entryIndex, memberIndex, filePath: null, fileName: null };
}

function groups(...pagesList: DiffGroupPage[][]): DiffGroup[] {
  return pagesList.map((pages, groupNo) => ({ groupNo, pages }));
}

describe('applyDiffGroupEdit', () => {
  it('merge: 未所属 2 ページから新グループを作る', () => {
    const p1 = pg(0, 0, 0);
    const p2 = pg(0, 1, 0);
    const result = applyDiffGroupEdit([], { op: 'merge', pages: [p1, p2] });
    expect(result).toEqual([{ groupNo: 0, pages: [p1, p2] }]);
  });

  it('merge: 既存グループの一部を指定すると分割される', () => {
    const p1 = pg(0, 0, 0);
    const p2 = pg(0, 1, 0);
    const p3 = pg(0, 2, 0);
    const p4 = pg(0, 3, 0);
    const input = groups([p1, p2, p3, p4]);
    const result = applyDiffGroupEdit(input, { op: 'merge', pages: [p3, p4] });
    expect(result).toEqual([
      { groupNo: 0, pages: [p1, p2] },
      { groupNo: 1, pages: [p3, p4] }
    ]);
  });

  it('merge: 既存グループ + 未所属ページを全部指定すると追加される', () => {
    const p1 = pg(0, 0, 0);
    const p2 = pg(0, 1, 0);
    const p9 = pg(0, 9, 0);
    const input = groups([p1, p2]);
    const result = applyDiffGroupEdit(input, { op: 'merge', pages: [p1, p2, p9] });
    expect(result).toEqual([{ groupNo: 0, pages: [p1, p2, p9] }]);
  });

  it('merge: 2 つのグループの全ページを指定すると 1 つに統合される', () => {
    const p1 = pg(0, 0, 0);
    const p2 = pg(0, 1, 0);
    const p5 = pg(0, 5, 0);
    const p6 = pg(0, 6, 0);
    const input = groups([p1, p2], [p5, p6]);
    const result = applyDiffGroupEdit(input, { op: 'merge', pages: [p1, p2, p5, p6] });
    expect(result).toEqual([{ groupNo: 0, pages: [p1, p2, p5, p6] }]);
  });

  it('merge: 対象が 1 ページだけなら新グループは作られない（引き剥がしのみ）', () => {
    const p1 = pg(0, 0, 0);
    const p2 = pg(0, 1, 0);
    const p3 = pg(0, 2, 0);
    const input = groups([p1, p2, p3]);
    const result = applyDiffGroupEdit(input, { op: 'merge', pages: [p1] });
    expect(result).toEqual([{ groupNo: 0, pages: [p2, p3] }]);
  });

  it('merge: 引き剥がされて 1 ページになった旧グループは解散する', () => {
    const p1 = pg(0, 0, 0);
    const p2 = pg(0, 1, 0);
    const p3 = pg(0, 2, 0);
    const input = groups([p1, p2, p3]);
    const result = applyDiffGroupEdit(input, { op: 'merge', pages: [p2, p3] });
    expect(result).toEqual([{ groupNo: 0, pages: [p2, p3] }]);
  });

  it('remove: グループの一部を外す', () => {
    const p1 = pg(0, 0, 0);
    const p2 = pg(0, 1, 0);
    const p3 = pg(0, 2, 0);
    const input = groups([p1, p2, p3]);
    const result = applyDiffGroupEdit(input, { op: 'remove', pages: [p3] });
    expect(result).toEqual([{ groupNo: 0, pages: [p1, p2] }]);
  });

  it('remove: 残り 1 ページになったら解散する', () => {
    const p1 = pg(0, 0, 0);
    const p2 = pg(0, 1, 0);
    const input = groups([p1, p2]);
    const result = applyDiffGroupEdit(input, { op: 'remove', pages: [p2] });
    expect(result).toEqual([]);
  });

  it('remove: 未所属ページを指定しても変化しない', () => {
    const p1 = pg(0, 0, 0);
    const p2 = pg(0, 1, 0);
    const p9 = pg(0, 9, 0);
    const input = groups([p1, p2]);
    const result = applyDiffGroupEdit(input, { op: 'remove', pages: [p9] });
    expect(result).toEqual(input);
  });

  it('同じページを 2 回指定しても 1 回と同じ結果になる', () => {
    const p1 = pg(0, 0, 0);
    const p2 = pg(0, 1, 0);
    const p9 = pg(0, 9, 0);
    const input = groups([p1, p2]);
    const once = applyDiffGroupEdit(input, { op: 'merge', pages: [p1, p2, p9] });
    const twice = applyDiffGroupEdit(input, {
      op: 'merge',
      pages: [p1, p2, p9, p9, { ...p1 }]
    });
    expect(twice).toEqual(once);
  });

  it('再採番: 先頭ページ順（memberIndex 優先）に groupNo が振り直される', () => {
    const child1 = pg(1, 0, 0);
    const child2 = pg(1, 1, 0);
    const root1 = pg(0, 0, 0);
    const root2 = pg(0, 1, 0);
    const input: DiffGroup[] = [
      { groupNo: 5, pages: [child1, child2] },
      { groupNo: 3, pages: [root1, root2] }
    ];
    // 無関係な merge（未所属 2 ページ、本体 fileIndex 8/9）をかけても既存グループの
    // 再採番は先頭ページの comparePageOrder（memberIndex 優先）に従う
    const other1 = pg(0, 8, 0);
    const other2 = pg(0, 9, 0);
    const result = applyDiffGroupEdit(input, { op: 'merge', pages: [other1, other2] });
    expect(result.map((g) => g.groupNo)).toEqual([0, 1, 2]);
    expect(result[0].pages).toEqual([root1, root2]);
    expect(result[1].pages).toEqual([other1, other2]);
    expect(result[2].pages).toEqual([child1, child2]);
  });

  it('再採番: pages が comparePageOrder 順に並ぶ（入力が逆順でも）', () => {
    const p1 = pg(0, 0, 0);
    const p2 = pg(0, 1, 0);
    const result = applyDiffGroupEdit([], { op: 'merge', pages: [p2, p1] });
    expect(result).toEqual([{ groupNo: 0, pages: [p1, p2] }]);
  });

  it('入力の groups / pages を変更しない', () => {
    const p1 = pg(0, 0, 0);
    const p2 = pg(0, 1, 0);
    const p3 = pg(0, 2, 0);
    const p4 = pg(0, 3, 0);
    const input = groups([p1, p2, p3, p4]);
    const snapshot = JSON.parse(JSON.stringify(input)) as DiffGroup[];
    applyDiffGroupEdit(input, { op: 'merge', pages: [p3, p4] });
    expect(input).toEqual(snapshot);
  });

  it('contentId が違う同じ fileIndex/entryIndex は別ページとして扱う（家族をまたぐ merge）', () => {
    const rootP3 = pg(0, 2, 0, 1);
    const childP3 = pg(1, 2, 0, 2);
    const result = applyDiffGroupEdit([], { op: 'merge', pages: [rootP3, childP3] });
    expect(result).toEqual([{ groupNo: 0, pages: [rootP3, childP3] }]);
  });
});
