// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { formatCsv } from './formatCsv';
import { parseCsv } from './parseCsv';

describe('formatCsv', () => {
  it('全セルを常に引用する', () => {
    // 「必要なときだけ引用」にすると、値が変わっていないのに引用の有無だけ変わった
    // ファイルが生まれ、世代間の diff が読めなくなる
    expect(formatCsv([['id', 'SF']], { eol: '\n' })).toBe('"id","SF"\n');
  });

  it('値の中の二重引用符をエスケープする', () => {
    expect(formatCsv([['a"b']], { eol: '\n' })).toBe('"a""b"\n');
  });

  it('eol の指定が効き、最終行の後にも改行を置く', () => {
    expect(formatCsv([['a'], ['b']], { eol: '\r\n' })).toBe('"a"\r\n"b"\r\n');
    expect(formatCsv([['a'], ['b']], { eol: '\n' })).toBe('"a"\n"b"\n');
  });

  it('行が無いときは空文字列（改行だけのファイルを作らない）', () => {
    expect(formatCsv([], { eol: '\r\n' })).toBe('');
  });

  it.each([
    { eol: '\r\n' as const, label: 'CRLF' },
    { eol: '\n' as const, label: 'LF' }
  ])('parseCsv ∘ formatCsv が恒等になる（$label）', ({ eol }) => {
    // 往復の不動点性の土台。ここが崩れると「無編集で戻したのに差分が出る」
    const rows = [
      ['id', 'title', 'aliases'],
      ['1', 'ばらーど🎵', 'A|B'],
      ['2', 'カンマ, と "引用" と\n改行', ''],
      ['3', '  前後に空白  ', 'x']
    ];
    const parsed = parseCsv(formatCsv(rows, { eol }));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.records.map((r) => r.cells)).toEqual(rows);
  });

  it('eol を変えても値の並びは変わらない（改行以外のバイト列が同じ）', () => {
    const rows = [
      ['id', 'title'],
      ['1', 'SF']
    ];
    const crlf = formatCsv(rows, { eol: '\r\n' });
    const lf = formatCsv(rows, { eol: '\n' });
    expect(crlf.replace(/\r\n/g, '\n')).toBe(lf);
  });
});
