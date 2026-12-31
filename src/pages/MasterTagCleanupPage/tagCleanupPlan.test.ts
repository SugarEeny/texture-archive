import { describe, it, expect } from 'vitest';
import {
  buildCandidates,
  buildOps,
  collectCostumeNames,
  collectMissingNames,
  totalTrashed,
  totalUsage,
  type CleanupRow
} from './tagCleanupPlan';
import type { TagDetail } from '../../services/api';

function tag(id: number, name: string, extra: Partial<TagDetail> = {}): TagDetail {
  return {
    id,
    name,
    categoryId: null,
    adult: false,
    primaryParentId: null,
    primaryParentTitle: null,
    parentIds: [],
    usageCount: 0,
    aliases: [],
    ...extra
  };
}

describe('buildCandidates', () => {
  it('括弧を含むタグだけを候補にする', () => {
    const candidates = buildCandidates([tag(1, '佐藤太郎(制服)'), tag(2, '佐藤太郎')]);
    expect(candidates.map((c) => c.tag.id)).toEqual([1]);
  });

  it('括弧の外を先頭・括弧の中を後続の分割先にする', () => {
    const [candidate] = buildCandidates([tag(1, '佐藤太郎(制服)')]);
    expect(candidate.initialTargets.map((t) => t.name)).toEqual(['佐藤太郎', '制服']);
  });

  it('既存タグと同名の分割先には既存タグの id を入れる', () => {
    const [candidate] = buildCandidates([tag(1, '佐藤太郎(制服)'), tag(2, '佐藤太郎')]);
    expect(candidate.initialTargets[0]).toEqual({ id: 2, name: '佐藤太郎' });
  });

  it('未存在の分割先は id=null にする（適用前に作成が要ることを表す）', () => {
    const [candidate] = buildCandidates([tag(1, '佐藤太郎(制服)')]);
    expect(candidate.initialTargets[1]).toEqual({ id: null, name: '制服' });
  });

  it('親を持つタグでも生の name だけを見る（表示名の括弧を誤検出しない）', () => {
    // formatTagName の出力（`制服 (佐藤太郎)`）に suggestSplit を当てると
    // 親を持つ全タグが候補になってしまうため、name のみで判定する
    const candidates = buildCandidates([
      tag(1, '制服', { primaryParentId: 2, primaryParentTitle: '佐藤太郎' })
    ]);
    expect(candidates).toEqual([]);
  });
});

const row = (
  id: number,
  name: string,
  targets: CleanupRow['targets'],
  usageCount = 0
): CleanupRow => ({
  tag: tag(id, name, { usageCount }),
  targets
});

describe('collectMissingNames', () => {
  it('id を持たない分割先の名前だけを集める', () => {
    const names = collectMissingNames([
      row(1, '佐藤太郎(制服)', [
        { id: 2, name: '佐藤太郎' },
        { id: null, name: '制服' }
      ])
    ]);
    expect(names).toEqual(['制服']);
  });

  it('複数行に同じ名前が出ても1回だけ数える', () => {
    const names = collectMissingNames([
      row(1, '佐藤太郎(制服)', [{ id: null, name: '制服' }]),
      row(2, '鈴木花子(制服)', [{ id: null, name: '制服' }])
    ]);
    expect(names).toEqual(['制服']);
  });
});

describe('collectCostumeNames', () => {
  const missing = (name: string) => ({ id: null, name });

  it('括弧の中から新しく作る名前だけを集める', () => {
    const names = collectCostumeNames([
      row(1, '佐藤太郎(制服)', [missing('佐藤太郎'), missing('制服')]),
      row(2, '鈴木花子(制服)', [{ id: 5, name: '鈴木花子' }, missing('制服')]),
      row(3, '鈴木花子(水着)', [
        { id: 5, name: '鈴木花子' },
        { id: 6, name: '水着' }
      ])
    ]);
    expect([...names]).toEqual(['制服']);
  });

  it('自動で分かれない形（括弧が 2 組）と、行で足した名前は集めない', () => {
    const names = collectCostumeNames([
      row(1, '太郎(作品A)(制服)', [missing('太郎'), missing('作品A'), missing('制服')]),
      row(2, '花子(制服B)', [missing('花子'), missing('足した名前')])
    ]);
    expect([...names]).toEqual([]);
  });

  it('ほかの行でキャラとして作る名前は集めない', () => {
    const names = collectCostumeNames([
      row(1, '太郎(花子)', [missing('太郎'), missing('花子')]),
      row(2, '花子(制服)', [missing('花子'), missing('制服')])
    ]);
    expect([...names]).toEqual(['制服']);
  });
});

describe('buildOps', () => {
  it('行ごとに1つの写像を作る。分割した先には元のタグ名を別名として残さない', () => {
    const ops = buildOps(
      [
        row(1, '佐藤太郎(制服)', [
          { id: 2, name: '佐藤太郎' },
          { id: null, name: '制服' }
        ])
      ],
      new Map([['制服', 99]])
    );
    expect(ops).toEqual([{ fromTagId: 1, toTagIds: [2, 99], keepAlias: false }]);
  });

  it('元タグ自身を指す分割先は落とす（サーバーが 400 で弾くため）。1 つだけなら統合なので別名を残す', () => {
    const ops = buildOps(
      [
        row(1, '佐藤太郎(制服)', [
          { id: 1, name: '佐藤太郎(制服)' },
          { id: 2, name: '佐藤太郎' }
        ])
      ],
      new Map()
    );
    expect(ops).toEqual([{ fromTagId: 1, toTagIds: [2], keepAlias: true }]);
  });

  it('分割先の id が解決できない行は写像に含めない', () => {
    const ops = buildOps([row(1, '佐藤太郎(制服)', [{ id: null, name: '制服' }])], new Map());
    expect(ops).toEqual([]);
  });
});

describe('totalUsage', () => {
  it('選択行の usageCount を合計する（行ごとに件数 API を撃たない）', () => {
    const rows = [
      row(1, '佐藤太郎(制服)', [{ id: 2, name: '佐藤太郎' }], 5),
      row(2, '鈴木花子(制服)', [{ id: 3, name: '鈴木花子' }], 7)
    ];
    expect(totalUsage(rows)).toBe(12);
  });
});

describe('totalTrashed', () => {
  // 統合・分割はゴミ箱の作品の付与も付け替えるので、合計（usageCount）に添える内数
  it('選択行の trashedCount を合計する（無い行は 0 扱い）', () => {
    const rows: CleanupRow[] = [
      { tag: tag(1, '佐藤太郎(制服)', { usageCount: 5, trashedCount: 2 }), targets: [] },
      { tag: tag(2, '鈴木花子(制服)', { usageCount: 7, trashedCount: 1 }), targets: [] },
      { tag: tag(3, '田中一郎(制服)', { usageCount: 1 }), targets: [] }
    ];
    expect(totalTrashed(rows)).toBe(3);
  });
});
