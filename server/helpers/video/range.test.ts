// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { parseRangeHeader } from './range';

describe('parseRangeHeader', () => {
  it('"bytes=0-1023" を {start:0, end:1023} として返す', () => {
    expect(parseRangeHeader('bytes=0-1023', 5000)).toEqual({ start: 0, end: 1023 });
  });

  it('終端省略 "bytes=1000-" はファイル末尾まで', () => {
    expect(parseRangeHeader('bytes=1000-', 5000)).toEqual({ start: 1000, end: 4999 });
  });

  it('サフィックス "bytes=-500" は末尾 500 バイト', () => {
    expect(parseRangeHeader('bytes=-500', 5000)).toEqual({ start: 4500, end: 4999 });
  });

  it('end がファイルサイズを超える場合は末尾にクランプ', () => {
    expect(parseRangeHeader('bytes=0-99999', 5000)).toEqual({ start: 0, end: 4999 });
  });

  it('サフィックスがファイルサイズを超える場合は先頭から全体', () => {
    expect(parseRangeHeader('bytes=-99999', 5000)).toEqual({ start: 0, end: 4999 });
  });

  it('start がファイルサイズ以上は満たせない → null', () => {
    expect(parseRangeHeader('bytes=5000-', 5000)).toBeNull();
    expect(parseRangeHeader('bytes=6000-7000', 5000)).toBeNull();
  });

  it('start > end は不正 → null', () => {
    expect(parseRangeHeader('bytes=200-100', 5000)).toBeNull();
  });

  it('複数レンジは非対応 → null（呼び出し側は 200 全体応答にフォールバック）', () => {
    expect(parseRangeHeader('bytes=0-1,2-3', 5000)).toBeNull();
  });

  it('bytes= 接頭辞なし・未定義・不正値・空サイズは null', () => {
    expect(parseRangeHeader('items=0-1023', 5000)).toBeNull();
    expect(parseRangeHeader('bytes=abc-def', 5000)).toBeNull();
    expect(parseRangeHeader('bytes=-', 5000)).toBeNull();
    expect(parseRangeHeader(undefined, 5000)).toBeNull();
    expect(parseRangeHeader('', 5000)).toBeNull();
    expect(parseRangeHeader('bytes=0-1023', 0)).toBeNull();
  });
});
