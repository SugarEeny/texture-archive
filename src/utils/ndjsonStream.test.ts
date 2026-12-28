import { describe, it, expect } from 'vitest';
import { splitNdjson } from './ndjsonStream';

describe('splitNdjson', () => {
  it('改行区切りの完全な 2 行 → lines=2, rest=""', () => {
    const { lines, rest } = splitNdjson('{"a":1}\n{"b":2}\n');
    expect(lines).toEqual(['{"a":1}', '{"b":2}']);
    expect(rest).toBe('');
  });

  it('末尾に改行なし → 最後の断片は rest に残る', () => {
    const { lines, rest } = splitNdjson('{"a":1}\n{"b":2}');
    expect(lines).toEqual(['{"a":1}']);
    expect(rest).toBe('{"b":2}');
  });

  it('単一の改行付き行 → lines=1, rest=""', () => {
    const { lines, rest } = splitNdjson('{"x":42}\n');
    expect(lines).toEqual(['{"x":42}']);
    expect(rest).toBe('');
  });

  it('空文字列 → lines=[], rest=""', () => {
    const { lines, rest } = splitNdjson('');
    expect(lines).toEqual([]);
    expect(rest).toBe('');
  });

  it('改行のみ → lines=[], rest="" (空行を除外する)', () => {
    const { lines, rest } = splitNdjson('\n\n');
    expect(lines).toEqual([]);
    expect(rest).toBe('');
  });

  it('行跨ぎチャンク: rest を前置して結合したら行が完成する', () => {
    // chunk1 でテキスト途中まで受信
    const r1 = splitNdjson('{"step":"sav');
    expect(r1.lines).toEqual([]);
    expect(r1.rest).toBe('{"step":"sav');

    // chunk2 で残りを受信して完成
    const r2 = splitNdjson(r1.rest + 'ing"}\n');
    expect(r2.lines).toEqual(['{"step":"saving"}']);
    expect(r2.rest).toBe('');
  });
});
