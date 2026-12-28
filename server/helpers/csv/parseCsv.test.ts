// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { parseCsv } from './parseCsv';

/** 成功前提で records を取り出す（失敗したらテストをその場で落とす） */
function records(text: string) {
  const result = parseCsv(text);
  if (!result.ok) throw new Error(`パースに失敗した: ${result.message}`);
  return result.records;
}

function cells(text: string): string[][] {
  return records(text).map((r) => r.cells);
}

describe('parseCsv', () => {
  it('CRLF / LF / CR のどれでも同じ結果になる', () => {
    const expected = [
      ['id', 'title'],
      ['1', 'SF']
    ];
    expect(cells('id,title\r\n1,SF')).toEqual(expected);
    expect(cells('id,title\n1,SF')).toEqual(expected);
    expect(cells('id,title\r1,SF')).toEqual(expected);
  });

  it('改行が混在していても行が崩れない', () => {
    expect(cells('a\r\nb\nc\rd')).toEqual([['a'], ['b'], ['c'], ['d']]);
  });

  it('引用の中のカンマ・改行・二重引用符を値として読む', () => {
    expect(cells('"a,b","c""d"')).toEqual([['a,b', 'c"d']]);
    expect(cells('"1\n2"')).toEqual([['1\n2']]);
  });

  it('セル内の CRLF と CR は \\n に揃える', () => {
    // 揃えないと、同じ内容が書き出し方によって別の文字列になり「変更なし」の判定がずれる
    expect(cells('"a\r\nb"')).toEqual([['a\nb']]);
    expect(cells('"a\rb"')).toEqual([['a\nb']]);
  });

  it('セル内改行があっても行番号は物理行と一致する', () => {
    // ここが崩れると「42行目を直してください」が嘘になる
    const parsed = records('id,title\n1,"あ\nい\nう"\n2,SF');
    expect(parsed.map((r) => r.line)).toEqual([1, 2, 5]);
    expect(parsed[2]?.cells).toEqual(['2', 'SF']);
  });

  it('末尾改行が 0 個でも 1 個でも 3 個でも件数が変わらない', () => {
    expect(cells('a,b\r\nc,d')).toHaveLength(2);
    expect(cells('a,b\r\nc,d\r\n')).toHaveLength(2);
    expect(cells('a,b\r\nc,d\r\n\r\n\r\n')).toHaveLength(2);
  });

  it('空行と全セル空の行は件数に数えない', () => {
    expect(cells('a,b\n\n,,,\nc,d')).toEqual([
      ['a', 'b'],
      ['c', 'd']
    ]);
  });

  it('空白だけのセルが並ぶ行も空行として落とす', () => {
    expect(cells('a,b\n  ,  \nc,d')).toHaveLength(2);
  });

  it('セルの一部だけが空でも行は残す', () => {
    expect(cells('a,b\n1,\n')).toEqual([
      ['a', 'b'],
      ['1', '']
    ]);
  });

  it('sep= 行は読み飛ばすが行番号は物理のまま数える', () => {
    // 読み飛ばしぶんを詰めると、以降のエラー行番号が Excel の表示と 1 ずれる
    const parsed = records('sep=,\r\nid,title\r\n1,SF');
    expect(parsed.map((r) => r.cells)).toEqual([
      ['id', 'title'],
      ['1', 'SF']
    ]);
    expect(parsed.map((r) => r.line)).toEqual([2, 3]);
  });

  it('閉じていない引用符は開始位置つきで失敗する', () => {
    const result = parseCsv('id,title\n1,"あ\nい');
    expect(result).toMatchObject({ ok: false, line: 2, column: 2 });
    if (!result.ok) expect(result.message).toBe('引用符が閉じていません');
  });

  it('閉じ引用符の直後のゴミを黙って通さない', () => {
    const result = parseCsv('"ABC"DEF');
    expect(result).toMatchObject({ ok: false, message: '引用符の閉じ方が正しくありません' });
  });

  it('セルの途中から始まる引用符を弾く', () => {
    expect(parseCsv('AB"CD"')).toMatchObject({ ok: false });
  });

  it('空文字列はレコード 0 件（エラーではない）', () => {
    expect(parseCsv('')).toEqual({ ok: true, records: [] });
  });

  it('引用された空セルは空行と区別する', () => {
    // `""` は「明示的に空」。空行として落とすと「クリアする指示」が消える
    expect(cells('a\n"",x')).toEqual([['a'], ['', 'x']]);
  });
});
