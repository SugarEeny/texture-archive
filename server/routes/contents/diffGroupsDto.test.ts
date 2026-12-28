// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { buildDiffGroupsResponse, type DtoMember } from './diffGroupsDto';
import type { DiffGroupMemberRow } from '../../helpers/diffGroups/persistDiffGroups';

function member(
  contentId: number,
  memberIndex: number,
  pageMap: Map<string, number> | null
): DtoMember {
  return { contentId, memberIndex, pageMap };
}

function row(
  contentId: number,
  groupNo: number,
  fileIndex: number,
  entryIndex: number | null = 0
): DiffGroupMemberRow {
  return { contentId, groupNo, fileIndex, entryIndex, filePath: null, fileName: null };
}

const BASE_INPUT = {
  rootContentId: 1,
  status: 'computed' as const,
  version: 1,
  computedAt: new Date('2026-09-22T00:00:00.000Z'),
  edited: false
};

describe('buildDiffGroupsResponse', () => {
  it('2 グループを解決する', () => {
    const members = [
      member(
        1,
        0,
        new Map([
          ['0:0', 1],
          ['0:1', 2]
        ])
      ),
      member(
        2,
        1,
        new Map([
          ['0:0', 1],
          ['0:1', 2]
        ])
      )
    ];
    const rows = [row(1, 0, 0, 0), row(2, 0, 0, 0), row(1, 1, 0, 1), row(2, 1, 0, 1)];
    const result = buildDiffGroupsResponse({ ...BASE_INPUT, members, rows });
    expect(result.groups).toEqual([
      {
        groupNo: 0,
        pages: [
          { contentId: 1, page: 1 },
          { contentId: 2, page: 1 }
        ]
      },
      {
        groupNo: 1,
        pages: [
          { contentId: 1, page: 2 },
          { contentId: 2, page: 2 }
        ]
      }
    ]);
  });

  it('見えないメンバー（members に無い）の行は落ちるが、残り 2 ページ以上ならグループは残る', () => {
    const members = [
      member(1, 0, new Map([['0:0', 1]])),
      member(2, 1, new Map([['0:0', 1]]))
      // contentId 3（childB）は見えない = members に含まれない
    ];
    const rows = [row(1, 0, 0, 0), row(2, 0, 0, 0), row(3, 0, 0, 0)];
    const result = buildDiffGroupsResponse({ ...BASE_INPUT, members, rows });
    expect(result.groups).toEqual([
      {
        groupNo: 0,
        pages: [
          { contentId: 1, page: 1 },
          { contentId: 2, page: 1 }
        ]
      }
    ]);
  });

  it('落ちて 1 ページになったグループごと消える', () => {
    const members = [member(1, 0, new Map([['0:0', 1]]))];
    // contentId 2 は見えないので落ち、root の 1 ページしか残らない
    const rows = [row(1, 0, 0, 0), row(2, 0, 0, 0)];
    const result = buildDiffGroupsResponse({ ...BASE_INPUT, members, rows });
    expect(result.groups).toEqual([]);
  });

  it('groupNo は保存値のまま（途中のグループが消えても欠番になり詰めない）', () => {
    const members = [
      member(
        1,
        0,
        new Map([
          ['0:0', 1],
          ['0:1', 2],
          ['0:2', 3]
        ])
      ),
      // child は 0:1（groupNo 1 の対象ページ）だけ解決できない状態を模す
      member(
        2,
        1,
        new Map([
          ['0:0', 1],
          ['0:2', 3]
        ])
      )
    ];
    const rows = [
      row(1, 0, 0, 0),
      row(2, 0, 0, 0), // groupNo 0: 両方解決 → 残る
      row(1, 1, 0, 1),
      row(2, 1, 0, 1), // groupNo 1: child が解決できず root の1ページのみ → 消える
      row(1, 2, 0, 2),
      row(2, 2, 0, 2) // groupNo 2: 両方解決 → 残る
    ];
    const result = buildDiffGroupsResponse({ ...BASE_INPUT, members, rows });
    expect(result.groups.map((g) => g.groupNo)).toEqual([0, 2]);
  });

  it('member の pageMap に無いキーの行は落ちる', () => {
    const members = [
      member(1, 0, new Map([['0:0', 1]])),
      // fileIndex:entryIndex = 9:9 に対応する行が来るが、pageMap にそのキーが無い
      member(2, 1, new Map([['0:0', 1]]))
    ];
    const rows = [row(1, 0, 0, 0), row(2, 0, 9, 9)];
    const result = buildDiffGroupsResponse({ ...BASE_INPUT, members, rows });
    // 解決できたのは root の1ページだけなので 2ページ未満 → グループごと消える
    expect(result.groups).toEqual([]);
  });

  it('pages が comparePageOrder 順に並ぶ（行の入力順が逆でも memberIndex 順）', () => {
    const members = [member(1, 0, new Map([['0:0', 1]])), member(2, 1, new Map([['0:0', 1]]))];
    // 行の並びを子→本体の順にしても、出力は本体（memberIndex 0）が先
    const rows = [row(2, 0, 0, 0), row(1, 0, 0, 0)];
    const result = buildDiffGroupsResponse({ ...BASE_INPUT, members, rows });
    expect(result.groups).toEqual([
      {
        groupNo: 0,
        pages: [
          { contentId: 1, page: 1 },
          { contentId: 2, page: 1 }
        ]
      }
    ]);
  });

  it('status が none のときは rows を渡さなくても groups: [] を返し、computedAt は null になる', () => {
    const members = [member(1, 0, null)];
    const result = buildDiffGroupsResponse({
      rootContentId: 1,
      status: 'none',
      version: null,
      computedAt: null,
      edited: false,
      members,
      rows: []
    });
    expect(result).toEqual({
      rootContentId: 1,
      status: 'none',
      version: null,
      computedAt: null,
      edited: false,
      memberContentIds: [1],
      groups: []
    });
  });

  it('member.pageMap が null（ページを解決できないメンバー）なら行は落ちる', () => {
    const members = [member(1, 0, null), member(2, 1, new Map([['0:0', 1]]))];
    const rows = [row(1, 0, 0, 0), row(2, 0, 0, 0)];
    const result = buildDiffGroupsResponse({ ...BASE_INPUT, members, rows });
    // root の pageMap が null なので root 側の行が落ち、child の 1 ページしか残らずグループごと消える
    expect(result.groups).toEqual([]);
  });

  it('memberContentIds は members の順（本体が先、子は id 昇順）', () => {
    const members = [member(1, 0, new Map()), member(2, 1, new Map()), member(5, 2, new Map())];
    const result = buildDiffGroupsResponse({ ...BASE_INPUT, members, rows: [] });
    expect(result.memberContentIds).toEqual([1, 2, 5]);
  });
});
