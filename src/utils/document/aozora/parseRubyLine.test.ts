// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { parseRubyText } from './parseRubyLine';

describe('parseRubyText', () => {
  it('直前の漢字連続を基底としてルビを抽出する', () => {
    expect(parseRubyText('大変《たいへん》な一日')).toEqual({
      text: '大変な一日',
      rubies: [{ start: 0, end: 2, ruby: 'たいへん' }]
    });
  });

  it('｜（全角）で明示された基底を使う', () => {
    expect(parseRubyText('｜青空文庫《あおぞらぶんこ》で読む')).toEqual({
      text: '青空文庫で読む',
      rubies: [{ start: 0, end: 4, ruby: 'あおぞらぶんこ' }]
    });
  });

  it('|（半角）も基底指定として扱う', () => {
    expect(parseRubyText('前置き|ABC《えーびーしー》後')).toEqual({
      text: '前置きABC後',
      rubies: [{ start: 3, end: 6, ruby: 'えーびーしー' }]
    });
  });

  it('複数のルビをそれぞれ正しい位置で抽出する', () => {
    expect(parseRubyText('漢字《かんじ》と熟語《じゅくご》')).toEqual({
      text: '漢字と熟語',
      rubies: [
        { start: 0, end: 2, ruby: 'かんじ' },
        { start: 3, end: 5, ruby: 'じゅくご' }
      ]
    });
  });

  it('々 などの踊り字も漢字連続に含める', () => {
    expect(parseRubyText('日々《ひび》の暮らし')).toEqual({
      text: '日々の暮らし',
      rubies: [{ start: 0, end: 2, ruby: 'ひび' }]
    });
  });

  it('基底が特定できない《》は通常文字として残す', () => {
    expect(parseRubyText('そこで《すみません》と言った')).toEqual({
      text: 'そこで《すみません》と言った',
      rubies: []
    });
    expect(parseRubyText('《行頭のルビ記法》')).toEqual({
      text: '《行頭のルビ記法》',
      rubies: []
    });
  });

  it('ルビなしの行はそのまま返す', () => {
    expect(parseRubyText('ただの一行')).toEqual({ text: 'ただの一行', rubies: [] });
    expect(parseRubyText('')).toEqual({ text: '', rubies: [] });
  });
});
