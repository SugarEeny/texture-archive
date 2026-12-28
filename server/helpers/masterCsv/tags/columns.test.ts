// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { TAG_CSV_COLUMNS, tagParentIds, tagToCells, tagRowsToCsv } from './columns';
import type { TagSnapshot, TagSnapshotRow } from './snapshot';

function row(over: Partial<TagSnapshotRow> = {}): TagSnapshotRow {
  return {
    id: 1,
    title: 'SF',
    categoryId: 10,
    primaryParentId: null,
    parentIds: [],
    aliases: [],
    usageCount: 3,
    ...over
  };
}

function snapshotOf(rows: TagSnapshotRow[]): TagSnapshot {
  return {
    rows,
    byId: new Map(rows.map((r) => [r.id, r])),
    categoryNameById: new Map([
      [10, 'ジャンル'],
      [11, '属性']
    ]),
    categoryIdByName: new Map([
      ['ジャンル', 10],
      ['属性', 11]
    ])
  };
}

describe('TAG_CSV_COLUMNS', () => {
  it('9列を宣言した順に持つ', () => {
    expect(TAG_CSV_COLUMNS.map((c) => c.key)).toEqual([
      'id',
      'title',
      'category',
      'aliases',
      'parent_ids',
      'primary_parent_id',
      'parent_titles',
      'primary_parent_title',
      'usage_count'
    ]);
  });

  it('鍵は id、表示専用は3列', () => {
    expect(TAG_CSV_COLUMNS.filter((c) => c.role === 'key').map((c) => c.key)).toEqual(['id']);
    expect(TAG_CSV_COLUMNS.filter((c) => c.role === 'readonly').map((c) => c.key)).toEqual([
      'parent_titles',
      'primary_parent_title',
      'usage_count'
    ]);
  });
});

describe('tagParentIds', () => {
  it('TagRelation の親と primaryParentId の和を昇順で返す', () => {
    expect(tagParentIds(row({ parentIds: [5, 2], primaryParentId: 9 }))).toEqual([2, 5, 9]);
  });

  it('primaryParentId が関係に無くても和に含める', () => {
    // applyRemap は tags 側だけを書き替えるので「主たる親はあるが関係が無い」行が実在し得る。
    // 和を取ることで、書き出したファイルは常に primary ∈ parent_ids を満たす
    expect(tagParentIds(row({ parentIds: [], primaryParentId: 7 }))).toEqual([7]);
  });

  it('重複を畳む', () => {
    expect(tagParentIds(row({ parentIds: [7], primaryParentId: 7 }))).toEqual([7]);
  });

  it('トップレベルなら空', () => {
    expect(tagParentIds(row())).toEqual([]);
  });
});

describe('tagToCells', () => {
  it('カテゴリーを名前で、親を id と名前の両方で出す', () => {
    const parent = row({ id: 7, title: 'ジャンル親', categoryId: null });
    const child = row({ id: 1, title: 'SF', parentIds: [7], primaryParentId: 7 });
    expect(tagToCells(child, snapshotOf([parent, child]))).toEqual({
      id: '1',
      title: 'SF',
      category: 'ジャンル',
      aliases: '',
      parent_ids: '7',
      primary_parent_id: '7',
      parent_titles: 'ジャンル親',
      primary_parent_title: 'ジャンル親',
      usage_count: '3'
    });
  });

  it('parent_titles は parent_ids と同じ並びになる', () => {
    const a = row({ id: 2, title: 'A' });
    const b = row({ id: 5, title: 'B' });
    const child = row({ id: 1, parentIds: [5, 2], primaryParentId: null });
    const cells = tagToCells(child, snapshotOf([a, b, child]));
    expect(cells.parent_ids).toBe('2|5');
    expect(cells.parent_titles).toBe('A|B');
  });

  it('別名を区切りで連結する', () => {
    expect(tagToCells(row({ aliases: ['えすえふ', 'サイエンス'] }), snapshotOf([])).aliases).toBe(
      'えすえふ|サイエンス'
    );
  });

  it('カテゴリー未設定は空欄', () => {
    expect(tagToCells(row({ categoryId: null }), snapshotOf([])).category).toBe('');
  });

  it('値の CR を \\n に揃える', () => {
    // 揃えないと無編集の往復で差分が出て、しかも制御文字として弾かれ全部止まる
    const cells = tagToCells(row({ title: 'a\r\nb', aliases: ['c\rd'] }), snapshotOf([]));
    expect(cells.title).toBe('a\nb');
    expect(cells.aliases).toBe('c\nd');
  });

  it('NFD の title はそのまま出す（正規化しない）', () => {
    // ここで NFC へ寄せると、DB の値と CSV の値がずれて無編集の往復に差分が出る
    const nfd = 'ばらーど'.normalize('NFD');
    expect(nfd).not.toBe('ばらーど');
    expect(tagToCells(row({ title: nfd }), snapshotOf([])).title).toBe(nfd);
  });
});

describe('tagRowsToCsv', () => {
  it('1行目がヘッダで、以降が列の宣言順に並ぶ', () => {
    const rows = tagRowsToCsv(snapshotOf([row({ id: 1 }), row({ id: 2, title: 'FT' })]));
    expect(rows[0]).toEqual(TAG_CSV_COLUMNS.map((c) => c.key));
    expect(rows[1]?.[0]).toBe('1');
    expect(rows[2]?.[1]).toBe('FT');
    expect(rows).toHaveLength(3);
  });
});
