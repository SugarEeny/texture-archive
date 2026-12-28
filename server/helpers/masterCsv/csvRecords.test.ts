// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { toCsvRecords, splitList, joinList, parseIdCell } from './csvRecords';
import { parseCsv } from '../csv/parseCsv';
import type { MasterCsvColumn } from './dto';
import { HttpError } from '../HttpError';

const COLUMNS: MasterCsvColumn[] = [
  { key: 'id', role: 'key' },
  { key: 'title', role: 'writable' },
  { key: 'aliases', role: 'writable' },
  { key: 'usage_count', role: 'readonly' }
];

/** CSV 文字列をそのまま行に落とす（パーサとの結線ごと確かめるため文字列から始める） */
function build(text: string, maxRows = 100) {
  const parsed = parseCsv(text);
  if (!parsed.ok) throw new Error(`パースに失敗した: ${parsed.message}`);
  return toCsvRecords(parsed.records, COLUMNS, { maxRows });
}

describe('toCsvRecords', () => {
  it('列の順番が入れ替わっていても名前で引ける', () => {
    const { rows } = build('title,id\nSF,7');
    expect(rows[0]?.get('id')).toBe('7');
    expect(rows[0]?.get('title')).toBe('SF');
  });

  it('列名の前後の空白と大小を無視して照合する', () => {
    const { rows } = build('  ID  , Title \n7,SF');
    expect(rows[0]?.get('id')).toBe('7');
    expect(rows[0]?.get('title')).toBe('SF');
  });

  it('列が無ければ has が false になる（＝その属性を触らない）', () => {
    const { rows, presentColumns } = build('id,title\n7,SF');
    expect(rows[0]?.has('title')).toBe(true);
    expect(rows[0]?.has('aliases')).toBe(false);
    expect(presentColumns.has('aliases')).toBe(false);
  });

  it('列があって空なら has は true（＝クリア指示として読める）', () => {
    const { rows } = build('id,title,aliases\n7,SF,');
    expect(rows[0]?.has('aliases')).toBe(true);
    expect(rows[0]?.get('aliases')).toBe('');
  });

  it('空ヘッダ列は無視するが、列数の勘定には残す', () => {
    // Excel が付ける末尾の空列。位置を詰めると行側の列数と合わなくなる
    const { rows, ignoredColumns, errors } = build('id,title,,\n7,SF,,');
    expect(errors).toEqual([]);
    expect(ignoredColumns).toEqual([]);
    expect(rows[0]?.get('title')).toBe('SF');
  });

  it('未知の列は無視して通すが ignoredColumns に載せる', () => {
    const { rows, ignoredColumns } = build('id,title,memo\n7,SF,あとで');
    expect(ignoredColumns).toEqual(['memo']);
    expect(rows).toHaveLength(1);
  });

  it('列名が重複していたら 400', () => {
    expect(() => build('id,title,title\n7,SF,SF')).toThrow(HttpError);
    expect(() => build('id,title,title\n7,SF,SF')).toThrow(/列名が重複しています/);
  });

  it('id 列が無ければ 400', () => {
    expect(() => build('title,aliases\nSF,A')).toThrow('id 列がありません');
  });

  it('書き換えられる列が1つも無ければ 400', () => {
    expect(() => build('id,usage_count\n7,3')).toThrow('編集対象の列がありません');
  });

  it('データ行が無ければ 400', () => {
    expect(() => build('id,title')).toThrow('データ行がありません');
  });

  it('セル数がヘッダ数と違う行は行番号つきのエラーにして落とす', () => {
    // 足りないぶんを空で埋めると「末尾の列が落ちたファイル」が全消去に化ける
    const { rows, errors } = build('id,title,aliases\n7,SF\n8,FT,A');
    expect(rows).toHaveLength(1);
    expect(errors).toEqual([
      { line: 2, column: null, message: '列数が合いません（2列 / ヘッダは3列）' }
    ]);
  });

  it('セルが多すぎる行も同じく落とす', () => {
    const { errors } = build('id,title\n7,SF,余分');
    expect(errors[0]?.message).toBe('列数が合いません（3列 / ヘッダは2列）');
  });

  it('行数の上限を超えたら実数つきで 400', () => {
    const text = `id,title\n${Array.from({ length: 4 }, (_, i) => `${i + 1},T`).join('\n')}`;
    expect(() => build(text, 3)).toThrow(
      '行が多すぎます（4行 / 上限3行）。分けて取り込んでください'
    );
  });

  it('上限ちょうどは通す', () => {
    const text = `id,title\n${Array.from({ length: 3 }, (_, i) => `${i + 1},T`).join('\n')}`;
    expect(build(text, 3).rows).toHaveLength(3);
  });
});

describe('splitList / joinList', () => {
  it('区切りで分け、前後の空白を落とし、空要素を捨てる', () => {
    expect(splitList(' A | B ||C ')).toEqual(['A', 'B', 'C']);
  });

  it('空文字列は空配列', () => {
    expect(splitList('')).toEqual([]);
    expect(splitList('  |  ')).toEqual([]);
  });

  it('joinList と往復する', () => {
    expect(splitList(joinList(['A', 'B']))).toEqual(['A', 'B']);
    expect(joinList([])).toBe('');
  });
});

describe('parseIdCell', () => {
  it('空欄は新規作成（null）', () => {
    expect(parseIdCell('')).toBeNull();
    expect(parseIdCell('   ')).toBeNull();
  });

  it('半角の正の整数だけを受け付ける', () => {
    expect(parseIdCell('7')).toBe(7);
    expect(parseIdCell(' 42 ')).toBe(42);
  });

  it('表計算が化けさせた形は全て invalid にする', () => {
    // 黙って解釈すると別の行を更新してしまう
    for (const value of ['1.0', '1,000', '１', '0', '-1', '1e3', 'abc', '1 2', '+1']) {
      expect(parseIdCell(value)).toBe('invalid');
    }
  });

  it('安全な整数の範囲を超える値は invalid', () => {
    expect(parseIdCell('99999999999999999999')).toBe('invalid');
  });
});
