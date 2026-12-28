// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { buildPlan, type PlanEntry } from './planBuilder';
import type { MasterCsvColumn } from './dto';

const COLUMNS: MasterCsvColumn[] = [
  { key: 'id', role: 'key' },
  { key: 'title', role: 'writable' },
  { key: 'category', role: 'writable' },
  { key: 'usage_count', role: 'readonly' }
];

function entry(over: Partial<PlanEntry> = {}): PlanEntry {
  return {
    line: 2,
    id: 1,
    label: 'SF',
    before: { id: '1', title: 'SF', category: 'ジャンル', usage_count: '3' },
    after: { id: '1', title: 'SF', category: 'ジャンル', usage_count: '3' },
    ...over
  };
}

function build(entries: PlanEntry[], untouched = 0, maxDiffRows = 200) {
  return buildPlan(entries, COLUMNS, { untouched, maxDiffRows });
}

describe('buildPlan', () => {
  it('変わらない行は差分に出ず unchanged に数える', () => {
    // ここが空になることが「1文も発行しない」書き込みの根拠になる
    const result = build([entry()]);
    expect(result.diffs).toEqual([]);
    expect(result.summary).toEqual({ created: 0, updated: 0, unchanged: 1, untouched: 0 });
  });

  it('変わった列だけを旧→新で返す', () => {
    const result = build([
      entry({ after: { id: '1', title: 'サイエンス', category: 'ジャンル', usage_count: '3' } })
    ]);
    expect(result.diffs).toEqual([
      {
        line: 2,
        id: 1,
        label: 'SF',
        fields: [{ column: 'title', before: 'SF', after: 'サイエンス' }]
      }
    ]);
    expect(result.summary.updated).toBe(1);
  });

  it('鍵と表示専用の列は比較しない', () => {
    // usage_count を人が書き換えても「更新」にはならない（警告は別経路で出す）
    const result = build([
      entry({ after: { id: '1', title: 'SF', category: 'ジャンル', usage_count: '999' } })
    ]);
    expect(result.diffs).toEqual([]);
    expect(result.summary.unchanged).toBe(1);
  });

  it('新規行は created に数え、旧を空にして差分へ出す', () => {
    const result = build([
      entry({
        id: null,
        label: '新しいタグ',
        before: null,
        after: { title: '新しいタグ', category: '' }
      })
    ]);
    expect(result.summary.created).toBe(1);
    expect(result.diffs[0]?.fields).toEqual([{ column: 'title', before: '', after: '新しいタグ' }]);
  });

  it('列ごとの変更件数は更新だけを数える', () => {
    // 新規まで数えると「1列が全行の一定割合で変わる＝文字化け」の検知が鈍る
    const result = build([
      entry({ line: 2, after: { id: '1', title: 'X', category: 'ジャンル', usage_count: '3' } }),
      entry({ line: 3, id: 2, after: { id: '2', title: 'Y', category: '属性', usage_count: '3' } }),
      entry({ line: 4, id: null, before: null, after: { title: 'Z', category: '' } })
    ]);
    expect(result.changedColumnCounts).toEqual({ title: 2, category: 1 });
  });

  it('untouched をそのまま載せる（削除されないことを画面で見せるため）', () => {
    expect(build([], 42).summary.untouched).toBe(42);
  });

  it('差分は上限で丸め、畳んだ件数を返す', () => {
    const entries = Array.from({ length: 5 }, (_, i) =>
      entry({
        line: i + 2,
        id: i + 1,
        after: { id: String(i + 1), title: `T${i}`, category: 'ジャンル', usage_count: '3' }
      })
    );
    const result = build(entries, 0, 2);
    expect(result.diffs).toHaveLength(2);
    expect(result.diffTruncated).toBe(3);
    // 丸めても件数は全件ぶん数える（silent cap を作らない）
    expect(result.summary.updated).toBe(5);
    expect(result.changedColumnCounts.title).toBe(5);
  });

  it('変わらない行は上限を消費しない', () => {
    const entries = [
      entry({ line: 2 }),
      entry({
        line: 3,
        id: 2,
        after: { id: '2', title: 'X', category: 'ジャンル', usage_count: '3' }
      })
    ];
    const result = build(entries, 0, 1);
    expect(result.diffs).toHaveLength(1);
    expect(result.diffTruncated).toBe(0);
  });
});
