import { describe, it, expect } from 'vitest';
import { suggestSplit } from './tagSplit';

describe('suggestSplit', () => {
  it('末尾の括弧を base と inner に割る', () => {
    expect(suggestSplit('佐藤太郎(制服)')).toEqual({ base: '佐藤太郎', inner: ['制服'] });
  });

  it('括弧が複数あれば全て取り出す', () => {
    expect(suggestSplit('太郎(作品A)(制服)')).toEqual({
      base: '太郎',
      inner: ['作品A', '制服']
    });
  });

  it('括弧が先頭でも括弧外を連結して base にする', () => {
    expect(suggestSplit('(作品A)太郎')).toEqual({ base: '太郎', inner: ['作品A'] });
    expect(suggestSplit('佐藤(作品A)太郎')).toEqual({ base: '佐藤太郎', inner: ['作品A'] });
  });

  it('入れ子は深さを数えて最外側だけで割る', () => {
    expect(suggestSplit('太郎(作品A(続編))')).toEqual({ base: '太郎', inner: ['作品A(続編)'] });
  });

  it('入れ子の種類が違っても最外側だけで割る', () => {
    expect(suggestSplit('太郎(作品A[続編])')).toEqual({ base: '太郎', inner: ['作品A[続編]'] });
  });

  it('全角括弧・角括弧・全角角括弧も対象', () => {
    expect(suggestSplit('太郎（制服）')).toEqual({ base: '太郎', inner: ['制服'] });
    expect(suggestSplit('太郎[制服]')).toEqual({ base: '太郎', inner: ['制服'] });
    expect(suggestSplit('太郎［制服］')).toEqual({ base: '太郎', inner: ['制服'] });
  });

  it('種類の違う括弧が並んでもそれぞれ取り出す', () => {
    expect(suggestSplit('太郎(作品A)［制服］')).toEqual({
      base: '太郎',
      inner: ['作品A', '制服']
    });
  });

  it('『』 は対象外（作品名タグそのものを壊すため）', () => {
    expect(suggestSplit('『作品A』')).toBeNull();
    expect(suggestSplit('太郎『作品A』')).toBeNull();
  });

  it('括弧内が空なら null', () => {
    expect(suggestSplit('太郎()')).toBeNull();
    expect(suggestSplit('太郎(   )')).toBeNull();
  });

  it('括弧の1つでも中身が空なら null（片方だけ割ると意図がずれるため）', () => {
    expect(suggestSplit('太郎(作品A)()')).toBeNull();
  });

  it('base が空なら null（分割ではなく実質リネームのため）', () => {
    expect(suggestSplit('(作品A)')).toBeNull();
    expect(suggestSplit('  (作品A)  ')).toBeNull();
  });

  it('括弧が無ければ null', () => {
    expect(suggestSplit('佐藤太郎')).toBeNull();
    expect(suggestSplit('')).toBeNull();
  });

  it('閉じられていない括弧は null（どこまでが inner か読めないため）', () => {
    expect(suggestSplit('太郎(制服')).toBeNull();
    expect(suggestSplit('太郎(作品A)(制服')).toBeNull();
  });

  it('開きと閉じの種類が違うものは閉じたと見なさない', () => {
    // `）` は `(` の相方ではないので inner の一部として扱われ、`(` は閉じられないまま終わる
    expect(suggestSplit('太郎(制服）')).toBeNull();
  });

  it('前後の空白は落とし、内部の連続空白は保持する', () => {
    expect(suggestSplit('  佐藤  太郎 ( 制  服 ) ')).toEqual({
      base: '佐藤  太郎',
      inner: ['制  服']
    });
  });
});
