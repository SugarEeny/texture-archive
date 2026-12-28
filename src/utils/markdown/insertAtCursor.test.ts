import { describe, it, expect } from 'vitest';
import { insertAtCursor } from './insertAtCursor';

describe('insertAtCursor', () => {
  it('空の本文にはそのまま入り、キャレットは末尾に来る', () => {
    const snippet = '![表紙](ta:page/1)';
    expect(insertAtCursor('', 0, 0, snippet)).toEqual({
      value: snippet,
      caret: snippet.length
    });
  });

  it('段落の途中に入れるとき前後に空行を補って独立した段落にする', () => {
    const { value } = insertAtCursor('前の本文後の本文', 4, 4, 'X');
    expect(value).toBe('前の本文\n\nX\n\n後の本文');
  });

  it('既に空行が空いていれば重ねて足さない', () => {
    const { value } = insertAtCursor('前の本文\n\n\n\n後の本文', 6, 6, 'X');
    expect(value).toBe('前の本文\n\nX\n\n後の本文');
  });

  it('改行1つだけなら足りない分だけ補う', () => {
    const { value } = insertAtCursor('前\n後', 2, 2, 'X');
    expect(value).toBe('前\n\nX\n\n後');
  });

  it('末尾に入れるときは後ろに空行を足さない', () => {
    const body = '本文\n\n';
    const { value } = insertAtCursor(body, body.length, body.length, 'X');
    expect(value).toBe('本文\n\nX');
  });

  it('空行の途中（改行と改行の間）に入れても前後が空行で囲まれる', () => {
    // キャレットが '本文\n' の直後にあるケース。前1つ・後ろ1つを補う
    expect(insertAtCursor('本文\n\n', 3, 3, 'X').value).toBe('本文\n\nX\n\n');
  });

  it('選択範囲があれば置き換える', () => {
    const { value } = insertAtCursor('前\n\nここを置換\n\n後', 3, 8, 'X');
    expect(value).toBe('前\n\nX\n\n後');
  });

  it('キャレットは挿入した文字列の直後を指す', () => {
    const { value, caret } = insertAtCursor('前の本文', 4, 4, 'XY');
    expect(value.slice(0, caret)).toBe('前の本文\n\nXY');
  });

  it('範囲外のキャレットは本文の長さに丸める', () => {
    expect(insertAtCursor('abc', 99, 99, 'X').value).toBe('abc\n\nX');
    expect(insertAtCursor('abc', -5, -5, 'X').value).toBe('X\n\nabc');
  });

  it('start > end でも壊れない（範囲を正規化する）', () => {
    expect(insertAtCursor('abcdef', 4, 2, 'X').value).toBe('abcd\n\nX\n\nef');
  });
});
