// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { listCollectedRefs, parseCollectedRef, rewriteCollectedRefs } from './collectedRefs';

const toPage = (ref: { kind: string; position: number }) =>
  ref.kind === 'images' ? `ta:page/${ref.position}` : null;

describe('parseCollectedRef', () => {
  it('4 種の kind を受ける', () => {
    expect(parseCollectedRef('ta:images/3')).toEqual({ kind: 'images', position: 3 });
    expect(parseCollectedRef('ta:audio/1')).toEqual({ kind: 'audio', position: 1 });
    expect(parseCollectedRef('ta:video/12')).toEqual({ kind: 'video', position: 12 });
    expect(parseCollectedRef('ta:other/2')).toEqual({ kind: 'other', position: 2 });
  });

  it.each([
    'ta:images/0',
    'ta:images/99999999999999999999',
    'ta:movie/1',
    'ta:page/1',
    'ta:file/0',
    'ta:images/1?x=1',
    ' ta:images/1',
    'ta:images/',
    'ta:images/-1',
    'https://example.com/ta:images/1'
  ])('%s は null', (url) => {
    expect(parseCollectedRef(url)).toBeNull();
  });
});

describe('rewriteCollectedRefs', () => {
  it('画像・リンク・<> 付き・title 付きを書き換える', () => {
    const md = '![a](ta:images/1) [b](ta:images/2) [c](<ta:images/3>) ![d](ta:images/4 "t")';
    expect(rewriteCollectedRefs(md, toPage)).toBe(
      '![a](ta:page/1) [b](ta:page/2) [c](<ta:page/3>) ![d](ta:page/4 "t")'
    );
  });

  it('参照定義を書き換える（title・<> 付き・インデント 3 まで）', () => {
    const md =
      '[a]: ta:images/1\n   [b]: <ta:images/2> "t"\n    [c]: ta:images/3\n[d]: ta:images/4 "x"';
    expect(rewriteCollectedRefs(md, toPage)).toBe(
      '[a]: ta:page/1\n   [b]: <ta:page/2> "t"\n    [c]: ta:images/3\n[d]: ta:page/4 "x"'
    );
  });

  it('コードフェンス内は書き換えない（長い閉じ・別文字の入れ子も扱う）', () => {
    const md = [
      '```',
      '![a](ta:images/1)',
      '~~~',
      '![a](ta:images/1)',
      '````',
      '![x](ta:images/2)',
      '~~~~',
      '![a](ta:images/1)',
      '```',
      '![a](ta:images/1)',
      '~~~~~',
      '![y](ta:images/3)'
    ].join('\n');
    expect(rewriteCollectedRefs(md, toPage)).toBe(
      [
        '```',
        '![a](ta:images/1)',
        '~~~',
        '![a](ta:images/1)',
        '````',
        '![x](ta:page/2)',
        '~~~~',
        '![a](ta:images/1)',
        '```',
        '![a](ta:images/1)',
        '~~~~~',
        '![y](ta:page/3)'
      ].join('\n')
    );
  });

  it('インラインコード内は書き換えない', () => {
    const md = '`[a](ta:images/1)` ![b](ta:images/2) ``x ` [c](ta:images/3)`` ![d](ta:images/4)';
    expect(rewriteCollectedRefs(md, toPage)).toBe(
      '`[a](ta:images/1)` ![b](ta:page/2) ``x ` [c](ta:images/3)`` ![d](ta:page/4)'
    );
  });

  it('resolve が null を返した参照は残す', () => {
    const md = '![a](ta:audio/1) ![b](ta:images/2)';
    expect(rewriteCollectedRefs(md, toPage)).toBe('![a](ta:audio/1) ![b](ta:page/2)');
  });

  it('採録の参照でない宛先は触らない', () => {
    const md = '[a](https://example.com) [b](ta:page/1) [c](ta:images/0) ta:images/1';
    expect(rewriteCollectedRefs(md, toPage)).toBe(md);
  });

  it('二度かけても結果が変わらない（冪等）', () => {
    const md = '![a](ta:images/1)\n[b]: ta:images/2\n[c](ta:audio/1)';
    const once = rewriteCollectedRefs(md, toPage);
    expect(rewriteCollectedRefs(once, toPage)).toBe(once);
  });

  it('CRLF を保つ', () => {
    expect(rewriteCollectedRefs('![a](ta:images/1)\r\n![b](ta:images/2)', toPage)).toBe(
      '![a](ta:page/1)\r\n![b](ta:page/2)'
    );
  });
});

describe('listCollectedRefs', () => {
  it('出現順・重複込みで列挙し、コード内は数えない', () => {
    const md = [
      '![a](ta:images/2) [b](ta:video/1)',
      '`![x](ta:images/9)`',
      '```',
      '![x](ta:images/9)',
      '```',
      '[d]: ta:images/2',
      '![e](ta:page/1)'
    ].join('\n');
    expect(listCollectedRefs(md)).toEqual([
      { kind: 'images', position: 2 },
      { kind: 'video', position: 1 },
      { kind: 'images', position: 2 }
    ]);
  });

  it('参照が無ければ空配列', () => {
    expect(listCollectedRefs('本文のみ')).toEqual([]);
  });
});
