// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { parseTagRow } from './parseTagRow';
import { tagToCells } from './columns';
import type { MasterCsvRow } from '../csvRecords';
import type { TagSnapshot, TagSnapshotRow } from './snapshot';

/** 制御文字はソースに直接書かずエスケープで持つ（読めなくなるため） */
const SOH = '\u0001';

function tag(over: Partial<TagSnapshotRow> = {}): TagSnapshotRow {
  return {
    id: 1,
    title: 'SF',
    categoryId: 10,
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

/** 与えたキーだけが「CSV に列として存在する」行を作る */
function row(cells: Record<string, string>, line = 2): MasterCsvRow {
  return {
    line,
    has: (column) => Object.prototype.hasOwnProperty.call(cells, column),
    get: (column) => cells[column] ?? ''
  };
}

/** 既存タグの現在値をそのまま並べた行（＝無編集で戻したファイルの1行） */
function untouchedRow(existing: TagSnapshotRow, snapshot: TagSnapshot): MasterCsvRow {
  return row({ ...tagToCells(existing, snapshot) });
}

describe('parseTagRow の未変更セル', () => {
  it('区切り文字を含む既存の別名を、そのまま維持する（分割しない）', () => {
    // 現行 API は `A|B` という別名を作れる。往復で 2 件に割れると、人が触っていない行が壊れる
    const existing = tag({ aliases: ['A|B'] });
    const snapshot = snapshotOf([existing]);
    const result = parseTagRow(untouchedRow(existing, snapshot), snapshot);
    expect(result.errors).toEqual([]);
    expect(result.draft?.aliases).toEqual(['A|B']);
  });

  it('制御文字を含む既存の title を弾かない', () => {
    const existing = tag({ title: `S${SOH}F` });
    const snapshot = snapshotOf([existing]);
    const result = parseTagRow(untouchedRow(existing, snapshot), snapshot);
    expect(result.errors).toEqual([]);
    expect(result.draft?.title).toBe(`S${SOH}F`);
  });

  it('NFD の既存 title を NFC へ書き換えない', () => {
    // 書き換えると「無編集で戻したのに全行が更新される」ことになる
    const nfd = 'ばらーど'.normalize('NFD');
    const existing = tag({ title: nfd });
    const snapshot = snapshotOf([existing]);
    const result = parseTagRow(untouchedRow(existing, snapshot), snapshot);
    expect(result.draft?.title).toBe(nfd);
  });

  it('上限を超える長さの既存 title を弾かない', () => {
    const existing = tag({ title: 'あ'.repeat(300) });
    const snapshot = snapshotOf([existing]);
    expect(parseTagRow(untouchedRow(existing, snapshot), snapshot).errors).toEqual([]);
  });

  it('主たる親が関係に無い既存行でも通る', () => {
    // applyRemap が作り得る歪み。tagToCells が和を出すので primary ∈ parent_ids が成立している
    const parent = tag({ id: 7, title: '親' });
    const existing = tag({ id: 1, parentIds: [], primaryParentId: 7 });
    const snapshot = snapshotOf([parent, existing]);
    const result = parseTagRow(untouchedRow(existing, snapshot), snapshot);
    expect(result.errors).toEqual([]);
    expect(result.draft?.parentIds).toEqual([7]);
    expect(result.draft?.primaryParentId).toBe(7);
  });
});

describe('parseTagRow の変更セル', () => {
  it('変えた title だけを検証して NFC へ寄せる', () => {
    const existing = tag();
    const snapshot = snapshotOf([existing]);
    const nfd = 'ばらーど'.normalize('NFD');
    expect(nfd).not.toBe('ばらーど');
    const result = parseTagRow(row({ id: '1', title: nfd }), snapshot);
    expect(result.draft?.title).toBe('ばらーど');
  });

  it('変えた title の制御文字は弾く', () => {
    const snapshot = snapshotOf([tag()]);
    const result = parseTagRow(row({ id: '1', title: `SF${SOH}改` }), snapshot);
    expect(result.errors[0]).toMatchObject({ line: 2, column: 'title' });
    expect(result.draft).toBeNull();
  });

  it('表計算のエラー値がタグ名になる編集を弾く', () => {
    const snapshot = snapshotOf([tag()]);
    expect(parseTagRow(row({ id: '1', title: '#NAME?' }), snapshot).errors[0]?.message).toMatch(
      /表計算のエラー値/
    );
  });

  it('title を空にする編集は弾く', () => {
    const snapshot = snapshotOf([tag()]);
    expect(parseTagRow(row({ id: '1', title: '' }), snapshot).errors[0]?.message).toBe(
      'タグ名は必須です'
    );
  });

  // 衣装のタグは、対象のキャラの分だけ `キャラ(衣装)` を別名に持つ。1 作品で 100 個を超える
  it('別名は 500 個まで通し、501 個は弾く', () => {
    const snapshot = snapshotOf([tag()]);
    const aliases = Array.from({ length: 501 }, (_, i) => `キャラ${i}(水着)`);
    const parse = (names: string[]) =>
      parseTagRow(row({ id: '1', aliases: names.join('|') }), snapshot);

    const accepted = parse(aliases.slice(0, 500));
    expect(accepted.errors).toEqual([]);
    expect(accepted.draft?.aliases).toHaveLength(500);

    const rejected = parse(aliases);
    expect(rejected.errors).toEqual([
      { line: 2, column: 'aliases', message: '別名が多すぎます（上限500個）' }
    ]);
    expect(rejected.draft).toBeNull();
  });

  it('空セルはクリアとして読む', () => {
    const existing = tag({ aliases: ['えすえふ'] });
    const snapshot = snapshotOf([existing]);
    const result = parseTagRow(row({ id: '1', aliases: '' }), snapshot);
    expect(result.draft?.aliases).toEqual([]);
  });

  it('列が無ければ現状を維持する', () => {
    const existing = tag({ aliases: ['えすえふ'], categoryId: 11 });
    const snapshot = snapshotOf([existing]);
    const result = parseTagRow(row({ id: '1' }), snapshot);
    expect(result.draft?.aliases).toEqual(['えすえふ']);
    expect(result.draft?.categoryId).toBe(11);
    expect(result.draft?.title).toBe('SF');
  });

  it('別名は NFC へ寄せ、空要素と重複を落とす', () => {
    const snapshot = snapshotOf([tag()]);
    const result = parseTagRow(row({ id: '1', aliases: ' A | B ||A ' }), snapshot);
    expect(result.draft?.aliases).toEqual(['A', 'B']);
  });

  it('タグ名と同じ別名を弾く', () => {
    const snapshot = snapshotOf([tag()]);
    expect(parseTagRow(row({ id: '1', aliases: 'SF' }), snapshot).errors[0]?.message).toBe(
      'タグ名と同じ別名は登録できません'
    );
  });
});

describe('parseTagRow の id と親', () => {
  it('存在しない id は行番号つきで弾く', () => {
    const snapshot = snapshotOf([tag()]);
    expect(parseTagRow(row({ id: '99', title: 'X' }, 42), snapshot).errors).toEqual([
      { line: 42, column: 'id', message: 'id 99 のタグは存在しません' }
    ]);
  });

  it('数値でない id を弾く', () => {
    const snapshot = snapshotOf([tag()]);
    expect(parseTagRow(row({ id: '1.0', title: 'X' }), snapshot).errors[0]?.column).toBe('id');
  });

  it('id が空なら新規作成として扱う', () => {
    const snapshot = snapshotOf([tag()]);
    const result = parseTagRow(row({ id: '', title: '新しいタグ' }), snapshot);
    expect(result.errors).toEqual([]);
    expect(result.draft).toMatchObject({ id: null, title: '新しいタグ' });
  });

  it('新規行に title 列が無ければ弾く', () => {
    const snapshot = snapshotOf([tag()]);
    expect(parseTagRow(row({ id: '', aliases: 'A' }), snapshot).errors[0]?.column).toBe('title');
  });

  it('自分自身を親にする行を弾く', () => {
    const snapshot = snapshotOf([tag()]);
    expect(parseTagRow(row({ id: '1', parent_ids: '1' }), snapshot).errors[0]?.message).toBe(
      '自分自身を親にはできません'
    );
  });

  it('新規行を親に指定できないことを明示して弾く', () => {
    // 新規行はまだ id を持たないので、新規行同士の親子は張れない
    const snapshot = snapshotOf([tag()]);
    expect(parseTagRow(row({ id: '1', parent_ids: '99' }), snapshot).errors[0]?.message).toMatch(
      /新しく作る行は親にできません/
    );
  });

  it('主たる親が親一覧に無ければ弾く', () => {
    const parent = tag({ id: 7, title: '親' });
    const snapshot = snapshotOf([parent, tag({ id: 1 })]);
    const result = parseTagRow(row({ id: '1', parent_ids: '', primary_parent_id: '7' }), snapshot);
    expect(result.errors[0]?.message).toMatch(/主たる親（親）が親一覧に含まれていません/);
  });

  it('primary_parent_id 列が無いまま親を外す編集を、黙って通さない', () => {
    // 片方の列だけ直したときに階層が静かに外れるのを防ぐ
    const parent = tag({ id: 7, title: '親' });
    const child = tag({ id: 1, parentIds: [7], primaryParentId: 7 });
    const snapshot = snapshotOf([parent, child]);
    const result = parseTagRow(row({ id: '1', parent_ids: '' }), snapshot);
    expect(result.errors[0]?.column).toBe('primary_parent_id');
  });

  it('親と主たる親を揃えて変える編集は通る', () => {
    const parent = tag({ id: 7, title: '親' });
    const child = tag({ id: 1, parentIds: [7], primaryParentId: 7 });
    const snapshot = snapshotOf([parent, child]);
    const result = parseTagRow(row({ id: '1', parent_ids: '', primary_parent_id: '' }), snapshot);
    expect(result.errors).toEqual([]);
    expect(result.draft).toMatchObject({ parentIds: [], primaryParentId: null });
  });
});

describe('parseTagRow のカテゴリー', () => {
  it('名前で引ける', () => {
    const snapshot = snapshotOf([tag()]);
    expect(parseTagRow(row({ id: '1', category: '属性' }), snapshot).draft?.categoryId).toBe(11);
  });

  it('空欄は未分類にする', () => {
    const snapshot = snapshotOf([tag()]);
    expect(parseTagRow(row({ id: '1', category: '' }), snapshot).draft?.categoryId).toBeNull();
  });

  it('未知の名前はエラーにせず unknownCategory で返す', () => {
    // 同じ名前が何百行にも並ぶので、呼び出し側が名前ごとに1件へ畳んでからエラーにする
    const snapshot = snapshotOf([tag()]);
    const result = parseTagRow(row({ id: '1', category: 'キャラ' }), snapshot);
    expect(result.unknownCategory).toBe('キャラ');
    expect(result.errors).toEqual([]);
  });

  it('NFD で書かれたカテゴリー名も引ける', () => {
    const snapshot = snapshotOf([tag()]);
    const result = parseTagRow(row({ id: '1', category: '属性'.normalize('NFD') }), snapshot);
    expect(result.draft?.categoryId).toBe(11);
    expect(result.unknownCategory).toBeNull();
  });
});
