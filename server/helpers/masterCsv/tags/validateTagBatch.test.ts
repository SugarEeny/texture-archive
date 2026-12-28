// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { buildFinalTagState, detectTagViolations, validateTagBatch } from './validateTagBatch';
import type { TagDraft } from './parseTagRow';
import type { TagSnapshot, TagSnapshotRow } from './snapshot';

function tag(over: Partial<TagSnapshotRow> & { id: number }): TagSnapshotRow {
  return {
    title: `T${over.id}`,
    categoryId: null,
    primaryParentId: null,
    parentIds: [],
    aliases: [],
    usageCount: 0,
    ...over
  };
}

function snapshotOf(rows: TagSnapshotRow[]): TagSnapshot {
  return {
    rows,
    byId: new Map(rows.map((r) => [r.id, r])),
    categoryNameById: new Map(),
    categoryIdByName: new Map()
  };
}

/** 既存行をそのまま CSV に載せた（＝無編集の）draft */
function keep(row: TagSnapshotRow, line: number): TagDraft {
  return {
    line,
    id: row.id,
    title: row.title,
    categoryId: row.categoryId,
    aliases: [...row.aliases],
    parentIds: [...row.parentIds],
    primaryParentId: row.primaryParentId
  };
}

function draft(over: Partial<TagDraft> & { line: number }): TagDraft {
  return {
    id: null,
    title: 'X',
    categoryId: null,
    aliases: [],
    parentIds: [],
    primaryParentId: null,
    ...over
  };
}

const messages = (list: { message: string }[]): string[] => list.map((e) => e.message);

describe('buildFinalTagState', () => {
  it('CSV に出てこない既存行も母集団に含める', () => {
    // ここを絞ると「CSV に無い行の title と、CSV で足した別名の衝突」が見えなくなる
    const snapshot = snapshotOf([tag({ id: 1 }), tag({ id: 2 })]);
    const state = buildFinalTagState(snapshot, [draft({ line: 2, id: 1, title: '変更後' })]);
    expect(state.map((s) => s.key).sort((a, b) => a - b)).toEqual([1, 2]);
    expect(state.find((s) => s.key === 1)?.title).toBe('変更後');
  });

  it('新規行は適用前の状態に現れない負のキーを持つ', () => {
    const state = buildFinalTagState(snapshotOf([]), [
      draft({ line: 2, title: 'A' }),
      draft({ line: 3, title: 'B' })
    ]);
    expect(state.map((s) => s.key)).toEqual([-1, -2]);
  });
});

describe('鍵の重複', () => {
  it('トップレベルの同名 2 行を検出する', () => {
    // SQLite の UNIQUE は NULL 同士を区別しないので DB は受け付けてしまう
    const { errors } = validateTagBatch(snapshotOf([]), [
      draft({ line: 2, title: 'SF' }),
      draft({ line: 3, title: 'SF' })
    ]);
    expect(messages(errors)).toEqual(['トップレベルに同じ名前のタグが複数あります: SF']);
  });

  it('既存のトップレベルと同名へ改名する編集を検出する', () => {
    const snapshot = snapshotOf([tag({ id: 1, title: 'SF' }), tag({ id: 2, title: 'FT' })]);
    const { errors } = validateTagBatch(snapshot, [draft({ line: 2, id: 2, title: 'SF' })]);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.line).toBe(2);
  });

  it('同じ親の下の同名も検出する', () => {
    const snapshot = snapshotOf([tag({ id: 9, title: '親' })]);
    const { errors } = validateTagBatch(snapshot, [
      draft({ line: 2, title: 'SF', parentIds: [9], primaryParentId: 9 }),
      draft({ line: 3, title: 'SF', parentIds: [9], primaryParentId: 9 })
    ]);
    expect(messages(errors)).toEqual(['同じ親の下に同じ名前のタグが複数あります: SF']);
  });

  it('A と B のタイトル入れ替えは通る', () => {
    // 中間状態では衝突するが、適用後の状態では衝突しない
    const snapshot = snapshotOf([tag({ id: 1, title: 'A' }), tag({ id: 2, title: 'B' })]);
    const { errors } = validateTagBatch(snapshot, [
      draft({ line: 2, id: 1, title: 'B' }),
      draft({ line: 3, id: 2, title: 'A' })
    ]);
    expect(errors).toEqual([]);
  });
});

describe('title と別名の衝突', () => {
  it('別名として使われている名前を名乗る編集を検出する', () => {
    const snapshot = snapshotOf([tag({ id: 1, aliases: ['えすえふ'] }), tag({ id: 2 })]);
    const { errors } = validateTagBatch(snapshot, [draft({ line: 2, id: 2, title: 'えすえふ' })]);
    expect(messages(errors)).toEqual(['「えすえふ」がタグ名と別名の両方で使われています']);
  });

  it('既存のタグ名を別名に足す編集を検出する（逆方向）', () => {
    const snapshot = snapshotOf([tag({ id: 1, title: 'SF' }), tag({ id: 2, title: 'FT' })]);
    const { errors } = validateTagBatch(snapshot, [draft({ line: 2, id: 2, aliases: ['SF'] })]);
    expect(errors).toHaveLength(1);
  });

  it('CSV に無い行の title と、CSV で足した別名の衝突を検出する', () => {
    // 母集団を CSV の行だけに絞ると見えない。**適用後の状態全体**を見ている証明
    const snapshot = snapshotOf([tag({ id: 1, title: '守り' }), tag({ id: 2, title: 'FT' })]);
    const { errors } = validateTagBatch(snapshot, [draft({ line: 2, id: 2, aliases: ['守り'] })]);
    expect(messages(errors)).toEqual(['「守り」がタグ名と別名の両方で使われています']);
  });

  it('別名を消してから同名の title を名乗る編集は通す', () => {
    // 現状だけを見ると衝突して見えるが、適用後の状態では衝突しない正当な編集
    const snapshot = snapshotOf([tag({ id: 1, aliases: ['えすえふ'] }), tag({ id: 2 })]);
    const { errors } = validateTagBatch(snapshot, [
      draft({ line: 2, id: 1, aliases: [] }),
      draft({ line: 3, id: 2, title: 'えすえふ' })
    ]);
    expect(errors).toEqual([]);
  });
});

describe('親の循環と自己参照', () => {
  it('主たる親の 2 要素の循環を検出する', () => {
    const snapshot = snapshotOf([tag({ id: 1 }), tag({ id: 2 })]);
    const { errors } = validateTagBatch(snapshot, [
      draft({ line: 2, id: 1, parentIds: [2], primaryParentId: 2 }),
      draft({ line: 3, id: 2, parentIds: [1], primaryParentId: 1 })
    ]);
    expect(errors.length).toBeGreaterThan(0);
    expect(messages(errors).some((m) => m.includes('循環'))).toBe(true);
  });

  it('親タグ（多対多）の 3 要素の循環を検出する', () => {
    const snapshot = snapshotOf([tag({ id: 1 }), tag({ id: 2 }), tag({ id: 3 })]);
    const { errors } = validateTagBatch(snapshot, [
      draft({ line: 2, id: 1, parentIds: [2] }),
      draft({ line: 3, id: 2, parentIds: [3] }),
      draft({ line: 4, id: 3, parentIds: [1] })
    ]);
    expect(messages(errors).some((m) => m.includes('親タグが循環しています'))).toBe(true);
  });

  it('循環していない深い階層は通す', () => {
    const snapshot = snapshotOf([tag({ id: 1 }), tag({ id: 2 }), tag({ id: 3 })]);
    const { errors } = validateTagBatch(snapshot, [
      draft({ line: 2, id: 1, parentIds: [2], primaryParentId: 2 }),
      draft({ line: 3, id: 2, parentIds: [3], primaryParentId: 3 })
    ]);
    expect(errors).toEqual([]);
  });

  it('自分自身を親にしている状態を検出する', () => {
    const state = buildFinalTagState(snapshotOf([tag({ id: 1, parentIds: [1] })]), []);
    expect(messages(detectTagViolations(state)).some((m) => m.includes('自分自身'))).toBe(true);
  });
});

describe('既存の壊れと新しい壊れの切り分け', () => {
  it('取り込みの前からある違反は警告にして止めない', () => {
    // トップレベルの同名 2 件が既にある DB。触っていない以上、取り込みを止める理由がない
    const snapshot = snapshotOf([tag({ id: 1, title: 'SF' }), tag({ id: 2, title: 'SF' })]);
    const { errors, warnings } = validateTagBatch(snapshot, [
      draft({ line: 2, id: 1, title: 'SF', aliases: ['えすえふ'] })
    ]);
    expect(errors).toEqual([]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.message).toMatch(/取り込みの前からある状態です/);
  });

  it('既存の壊れを増やす編集は新しい違反として止める', () => {
    const snapshot = snapshotOf([
      tag({ id: 1, title: 'SF' }),
      tag({ id: 2, title: 'SF' }),
      tag({ id: 3, title: 'FT' })
    ]);
    const { errors, warnings } = validateTagBatch(snapshot, [
      draft({ line: 4, id: 3, title: 'SF' })
    ]);
    // 1-2 の組は前からある（警告）／1-3 と 2-3 の組は新しい（エラー）
    expect(warnings).toHaveLength(1);
    expect(errors).toHaveLength(2);
  });

  it('既存の壊れを直す編集を、残りの壊れで止めない', () => {
    // 3 件あった同名タグの 1 件を直す。組ではなくグループで比べると
    // 「残り 2 件」が新しい違反に見えて、直そうとした人を止めてしまう
    const snapshot = snapshotOf([
      tag({ id: 1, title: 'SF' }),
      tag({ id: 2, title: 'SF' }),
      tag({ id: 3, title: 'SF' })
    ]);
    const { errors, warnings } = validateTagBatch(snapshot, [
      draft({ line: 2, id: 3, title: 'サイエンス' })
    ]);
    expect(errors).toEqual([]);
    expect(warnings).toHaveLength(1);
  });

  it('無編集の CSV は何も報告しない', () => {
    const rows = [tag({ id: 1, title: 'A' }), tag({ id: 2, title: 'B', parentIds: [1] })];
    const snapshot = snapshotOf(rows);
    const drafts = rows.map((row, i) => keep(row, i + 2));
    expect(validateTagBatch(snapshot, drafts)).toEqual({ errors: [], warnings: [] });
  });

  it('特定の行に帰せない違反は行番号を null にする', () => {
    // 無理に行番号を付けると嘘になる
    const snapshot = snapshotOf([tag({ id: 1, title: 'SF' }), tag({ id: 2, title: 'SF' })]);
    const { warnings } = validateTagBatch(snapshot, [draft({ line: 5, id: 9, title: 'Z' })]);
    expect(warnings[0]?.line).toBeNull();
  });
});
